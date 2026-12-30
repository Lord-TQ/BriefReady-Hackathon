import type express from "express";
import { z } from "zod";
import type { Guard } from "./projects";
import {
  claim,
  grounded,
  invalid,
  openCount,
  quotes,
  spans,
  whole,
  type ProjectState,
} from "./projectState";
import type { Store } from "./store";
import { sections, unresolved } from "./src/pipeline";
import type { Claim } from "./src/types";

const title = z.string().trim().min(1).max(300);
const note = z.string().trim().max(5000).default("");
const submission = z.discriminatedUnion("kind", [
  // The scope as saved at this version, or with a reviewed Scope Replay draft.
  z.strictObject({
    kind: z.literal("scope"),
    title,
    note,
    version: whole,
    followup: z
      .strictObject({
        source: z.string().min(1).max(24000),
        claims: z.array(claim).max(2000),
      })
      .optional(),
  }),
  // Something the client has not said, with the words that prompted it.
  z.strictObject({
    kind: z.literal("assumption"),
    title,
    note,
    recommendation: z.string().trim().max(2000).default(""),
    evidence: spans.max(20).default([]),
  }),
  z.strictObject({
    kind: z.literal("delivery"),
    title,
    note,
    url: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .optional(),
  }),
]);
const decision = z.strictObject({
  status: z.enum(["approved", "rejected", "withdrawn"]),
  comment: z.string().trim().max(5000).default(""),
  // Replies to single findings, by id.
  notes: z.record(z.string().max(200), z.string().max(2000)).default({}),
});
const kinds = z.enum(["scope", "assumption", "delivery"]);

// Freeze what the client will read, so later edits cannot change what was
// approved. A finding the developer flagged stays open.
function scope(
  { source, result, flagged, edits }: ProjectState,
  followup?: { source: string; claims: z.infer<typeof claim>[] },
) {
  const claims = (followup?.claims ??
    result!.claims.map((c) =>
      flagged.includes(c.id)
        ? {
            ...c,
            status: "Unclear",
            reason: "Flagged for client confirmation.",
            question: "Can you confirm “" + c.value + "”?",
          }
        : c,
    )) as Claim[];
  return {
    request: source,
    // Findings quote this text: the request, then any client answers.
    source: result!.source,
    ...(followup && { followup: followup.source }),
    claims,
    brief: sections(claims),
    unresolved: unresolved(claims),
    // The developer's own wording, kept apart from sourced findings.
    edits: followup ? {} : edits,
  };
}

export function recordRoutes(
  router: express.Router,
  store: Store,
  only: Guard,
) {
  const team = only("owner", "developer");
  const none = { error: "Record not found." };
  router.get("/:id/records", (req, res) => {
    const kind = kinds.optional().safeParse(req.query.kind);
    if (!kind.success) return invalid(res, kind.error);
    const list = store.records(req.params.id);
    res.json(kind.data ? list.filter((r) => r.kind === kind.data) : list);
  });
  router.get("/:id/records/:number", (req, res) => {
    const record = store.record(req.params.id, Number(req.params.number));
    if (!record) return res.status(404).json(none);
    res.json(record);
  });
  router.post("/:id/records", team, (req, res) => {
    const parsed = submission.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed.error);
    const id = req.params.id as string;
    const { kind, title, ...body } = parsed.data;
    const saved = store.get(res.locals.workspace, id)!;
    const state = saved.state && (JSON.parse(saved.state) as ProjectState);
    let content: object = body;
    if ("version" in body) {
      if (body.version !== saved.version)
        return res.status(409).json({
          error:
            "This project was changed in another tab. Reload it before sharing.",
          version: saved.version,
        });
      if (!state || openCount(state) === null)
        return res.status(409).json({
          error: "Analyse and save the current request before sharing it.",
        });
      const { followup } = body;
      // Scope Replay marks findings from the follow-up with an F.
      if (
        followup &&
        !grounded(followup.claims, (id) =>
          id.startsWith("F") ? followup.source : state.result!.source,
        )
      )
        return res.status(400).json({
          error: "A finding does not match its source text.",
          field: "followup.claims",
        });
      content = { note: body.note, ...scope(state, followup) };
    } else if ("evidence" in body && body.evidence.length) {
      const source = state ? (state.result?.source ?? state.source) : "";
      if (!body.evidence.every(quotes(source)))
        return res.status(400).json({
          error: "The quote does not match the saved request.",
          field: "evidence",
        });
    }
    res
      .status(201)
      .json(
        store.submit(
          id,
          { kind, title, content: JSON.stringify(content) },
          res.locals.role,
        ),
      );
  });
  router.patch("/:id/records/:number", (req, res) => {
    const parsed = decision.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed.error);
    const { status, ...reply } = parsed.data;
    // Only the client approves. Developers can only take a request back.
    if ((res.locals.role === "client") === (status === "withdrawn"))
      return res.status(403).json({
        error:
          status === "withdrawn"
            ? "Only the developer can withdraw this."
            : "Only the client can approve or reject this.",
      });
    const { id } = req.params;
    const number = Number(req.params.number);
    const decided = store.decide(
      id,
      number,
      status,
      JSON.stringify(reply),
      res.locals.workspace,
    );
    if (decided) return res.json(decided);
    const current = store.record(id, number);
    if (!current) return res.status(404).json(none);
    res.status(409).json({
      error: "This was already " + current.status + ". Reload to see it.",
      status: current.status,
    });
  });
}
