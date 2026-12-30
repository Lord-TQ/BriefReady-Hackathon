import { codebaseGuidance } from "./src/generate/codebaseGuidance";
import { analyse } from "./src/pipeline";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { Guard } from "./projects";
import { invalid, type ProjectState } from "./projectState";
import type { Job } from "./scanWorker";
import type { Store } from "./store";
import type { Claim } from "./src/types";
import { compareSnapshots } from "./src/understand/codeChanges";
import {
  codebaseSchema,
  type CodebaseContext,
} from "./src/understand/codeContract";
import { githubName } from "./src/understand/repository";

export class ScanError extends Error {}
// The scanner's own explanations. Anything else could repeat file contents.
const known =
  /^(?:Invalid or unsafe ZIP|ZIP exceeds|Cannot read GitHub archive|Remove sensitive data|Expected a request|Invalid repository identifier)/;
const worker = fileURLToPath(new URL("scanWorker.ts", import.meta.url));

export function scan(job: Job, timeout = 60000): Promise<CodebaseContext> {
  // Pass what Node needs to start and reach GitHub. Leave every key behind.
  const env: NodeJS.ProcessEnv = {};
  for (const name of [
    "PATH",
    "SystemRoot",
    "TEMP",
    "TMP",
    "TMPDIR",
    "HOME",
    "USERPROFILE",
    "NODE_EXTRA_CA_CERTS",
    ...(job.consent ? ["GEMINI_API_KEY", "GEMINI_MODEL"] : []),
  ])
    if (process.env[name]) env[name] = process.env[name];
  const child = fork(worker, [], {
    env,
    execArgv: [
      "--import",
      import.meta.resolve("tsx"),
      "--max-old-space-size=512",
    ],
    serialization: "advanced",
    // Drop its output, which could quote the code it reads.
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  return new Promise<CodebaseContext>((resolve, reject) => {
    const failed = (
      message = "The scan did not finish. Try a smaller archive.",
    ) => reject(new ScanError(message));
    const timer = setTimeout(failed, timeout);
    child.once("message", (reply: { context?: unknown; error?: string }) => {
      const parsed = codebaseSchema.safeParse(reply.context);
      if (parsed.success) resolve(parsed.data);
      else failed(known.test(reply.error ?? "") ? reply.error : undefined);
    });
    child.once("error", () => failed());
    child.once("exit", () => {
      clearTimeout(timer);
      failed();
    });
    child.send(job, (error) => error && failed());
  }).finally(() => child.kill("SIGKILL"));
}

const link = z.strictObject({
  url: z.string().refine((url) => {
    try {
      return !!githubName(url);
    } catch {
      return false;
    }
  }, "Enter a public repository as https://github.com/owner/repository."),
});
const pair = z.strictObject({
  before: z.coerce.number().int().positive(),
  after: z.coerce.number().int().positive(),
});

export function scanRoutes(
  router: express.Router,
  store: Store,
  only: Guard,
  run = scan,
) {
  // Clients never see the code or its scans.
  const team = only("owner", "developer");
  const none = { error: "Scan not found." };
  let running = 0;
  router.post(
    "/:id/scans",
    team,
    rateLimit({ windowMs: 60000, limit: 10 }),
    express.raw({ type: "application/zip", limit: "16mb" }),
    async (req, res) => {
      const id = req.params.id as string;
      let input: Job["input"];
      if (Buffer.isBuffer(req.body))
        // One name per project, so its uploads can be compared.
        input = {
          kind: "zip",
          bytes: req.body,
          id: "project-" + id.slice(0, 8),
        };
      else {
        const parsed = link.safeParse(req.body);
        if (!parsed.success) return invalid(res, parsed.error);
        input = { kind: "github", url: parsed.data.url };
      }
      const { state } = store.get(res.locals.workspace, id)!;
      const saved = state && (JSON.parse(state) as ProjectState);
      if (running >= 2)
        return res
          .status(503)
          .json({ error: "Other scans are running. Try again in a minute." });
      running++;
      try {
        const context = await run({
          input,
          request: saved ? (saved.result?.source ?? saved.source) : "",
          claims: (saved && saved.result?.claims) as Claim[] | undefined,
          consent: req.get("X-Code-Review-Consent") === "yes",
        });
        // Access can end while a scan runs.
        if (
          !["owner", "developer"].includes(
            store.role(res.locals.workspace, id)!,
          )
        )
          return res.status(404).json({ error: "Project not found." });
        const number = store.addScan(id, JSON.stringify(context));
        res.status(201).json({ number, context });
      } catch (error) {
        if (!(error instanceof ScanError)) throw error;
        res.status(422).json({ error: error.message });
      } finally {
        running--;
      }
    },
  );
  router.get("/:id/scans", team, (req, res) => {
    res.json(
      store
        .scans(req.params.id as string)
        .map(({ number, createdAt, content }) => {
          const { repository, inspectedFiles } = JSON.parse(
            content,
          ) as CodebaseContext;
          return { number, createdAt, repository, inspectedFiles };
        }),
    );
  });
  router.get("/:id/scans/compare", team, (req, res) => {
    const parsed = pair.safeParse(req.query);
    if (!parsed.success) return invalid(res, parsed.error);
    const [before, after] = [parsed.data.before, parsed.data.after].map(
      (number) => store.scan(req.params.id as string, number),
    );
    if (!before || !after) return res.status(404).json(none);
    const [a, b] = [before, after].map(
      (text) => JSON.parse(text) as CodebaseContext,
    );
    if (a.repository.id !== b.repository.id)
      return res
        .status(409)
        .json({ error: "These scans are of different repositories." });
    res.json(compareSnapshots(a, b));
  });
  router.post(
    "/:id/scans/:number/impact",
    team,
    rateLimit({ windowMs: 60000, limit: 10 }),
    (req, res) => {
      const parsed = z
        .strictObject({
          snapshot: z.string().regex(/^[a-f0-9]{64}$/),
          followup: z.string().trim().min(1).max(24000).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) return invalid(res, parsed.error);
      const id = req.params.id as string;
      const text = store.scan(id, Number(req.params.number));
      if (!text) return res.status(404).json(none);
      const scan = JSON.parse(text) as CodebaseContext;
      const saved = store.get(res.locals.workspace, id)!.state;
      const state = saved && (JSON.parse(saved) as ProjectState);
      const source = state && (state.result?.source ?? state.source);
      if (
        scan.repository.snapshot !== parsed.data.snapshot ||
        scan.request !== source
      )
        return res
          .status(409)
          .json({ error: "Select a scan for the current saved request." });
      const followup = parsed.data.followup;
      const claims = followup
        ? analyse(followup).claims
        : (state && (state.result?.claims as Claim[] | undefined)) || [];
      const impact = codebaseGuidance(
        scan,
        followup ?? source,
        claims,
        !!followup,
      );
      if (!impact)
        return res
          .status(409)
          .json({ error: "The stored scan could not be verified." });
      res.json(impact);
    },
  );
  router.get("/:id/scans/:number", team, (req, res) => {
    const text = store.scan(req.params.id as string, Number(req.params.number));
    if (!text) return res.status(404).json(none);
    res.type("json").send(text);
  });
}
