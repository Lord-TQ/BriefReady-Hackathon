import { randomBytes } from "node:crypto";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { digest, type Role, type Store } from "./store";
import {
  invalid,
  openCount,
  projectState,
  whole,
  type ProjectState,
} from "./projectState";
import { readinessRoutes } from "./readiness";
import { recordRoutes } from "./records";
import { scanRoutes } from "./scans";

const name = z.string().trim().min(1).max(60);
const creation = z.strictObject({
  name,
  parentId: z.uuid().optional(),
  state: projectState.optional(),
});
const change = z
  .strictObject({
    version: whole,
    name: name.optional(),
    state: projectState.optional(),
  })
  .refine((c) => c.name !== undefined || c.state !== undefined, {
    message: "Send a name or state to save.",
  });

const invitation = z.strictObject({ role: z.enum(["developer", "client"]) });
const joining = z.strictObject({ token: z.string().regex(/^[\w-]{43}$/) });

const packed = (state?: ProjectState) =>
  state && { state: JSON.stringify(state), openCount: openCount(state) };

const cookie = "briefready_workspace";
const held = new RegExp("(?:^|;\\s*)" + cookie + "=([\\w-]{43})(?:;|$)");
export type Guard = (...roles: Role[]) => express.RequestHandler;
const absent = { error: "Project not found." };

// Tests can lower the limit and replace the scanner.
export function projectRoutes(
  store: Store,
  limit = 120,
  run?: Parameters<typeof scanRoutes>[3],
) {
  const router = express.Router();
  router.use(rateLimit({ windowMs: 60000, limit }));
  // There are no accounts. A random cookie that scripts cannot read owns the
  // projects, and only its hash is stored.
  router.use((req, res, next) => {
    const known = held.exec(req.get("cookie") ?? "")?.[1];
    const token = known ?? randomBytes(32).toString("base64url");
    res.cookie(cookie, token, {
      httpOnly: true,
      sameSite: "strict",
      secure: req.secure,
      path: "/api/projects",
      maxAge: 365 * 24 * 60 * 60 * 1000,
    });
    // Saving under a cookie the browser may refuse would lose the project.
    if (!known && req.method === "POST")
      return res.status(400).json({
        error:
          "Load your projects before saving. If this repeats, allow cookies for this site.",
      });
    res.locals.workspace = digest(token);
    next();
  });
  router.use(express.json({ limit: "4mb" }));
  // Someone without access learns nothing, not even that the project exists.
  router.param("id", (_req, res, next, id) => {
    const role = store.role(res.locals.workspace, id);
    if (!role) return res.status(404).json(absent);
    res.locals.role = role;
    next();
  });
  const only: Guard =
    (...roles) =>
    (_req, res, next) => {
      if (roles.includes(res.locals.role)) return next();
      res.status(403).json({
        error: "Your access to this project does not allow that.",
      });
    };
  const team = only("owner", "developer");
  const owner = only("owner");

  router.get("/", (_, res) => {
    res.json(store.list(res.locals.workspace));
  });
  router.post("/", (req, res) => {
    const parsed = creation.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed.error);
    const { name, parentId, state } = parsed.data;
    const above = parentId && store.role(res.locals.workspace, parentId);
    if (parentId && above !== "owner" && above !== "developer")
      return res.status(404).json({ error: "Previous project not found." });
    res.status(201).json(
      store.create(res.locals.workspace, {
        name,
        parentId,
        ...packed(state),
      }),
    );
  });
  router.post("/join", (req, res) => {
    const parsed = joining.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed.error);
    const joined = store.join(res.locals.workspace, parsed.data.token);
    if (!joined)
      return res.status(404).json({
        error: "This link has expired or was already used. Ask for a new one.",
      });
    if (joined === "member")
      return res
        .status(409)
        .json({ error: "This browser can already open the project." });
    res.status(201).json(joined);
  });
  router.get("/:id", (req, res) => {
    const { state, ...project } = store.get(
      res.locals.workspace,
      req.params.id,
    )!;
    // The working draft belongs to the developers.
    if (project.role === "client") return res.json(project);
    res.json({ ...project, state: state === null ? null : JSON.parse(state) });
  });
  router.get("/:id/people", owner, (req, res) => {
    res.json(store.people(req.params.id as string));
  });
  router.post("/:id/invites", owner, (req, res) => {
    const parsed = invitation.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed.error);
    const id = req.params.id as string;
    if (store.people(id).invites.length >= 20)
      return res.status(409).json({
        error: "Too many unused links. Revoke them before creating another.",
      });
    res.status(201).json(store.invite(id, parsed.data.role));
  });
  router.delete("/:id/invites", owner, (req, res) => {
    store.revokeInvites(req.params.id as string);
    res.sendStatus(204);
  });
  router.delete("/:id/members/:member", owner, (req, res) => {
    const { id, member } = req.params as Record<string, string>;
    if (!store.expel(id, member))
      return res.status(404).json({ error: "Member not found." });
    res.sendStatus(204);
  });
  router.patch("/:id", team, (req, res) => {
    const parsed = change.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed.error);
    const { version, name, state } = parsed.data;
    const { workspace } = res.locals;
    const id = req.params.id as string;
    const saved = store.update(workspace, id, version, {
      name,
      ...packed(state),
    });
    if (saved) return res.json(saved);
    const latest = store.get(workspace, id);
    if (!latest) return res.status(404).json(absent);
    res.status(409).json({
      error:
        "This project was changed in another tab. Reload it before saving again.",
      version: latest.version,
    });
  });
  router.delete("/:id", owner, (req, res) => {
    if (!store.remove(res.locals.workspace, req.params.id as string))
      return res.status(404).json(absent);
    res.sendStatus(204);
  });
  recordRoutes(router, store);
  readinessRoutes(router, store, only);
  scanRoutes(router, store, only, run);
  router.use(((error, _req, res, _next) => {
    if (error?.status === 413)
      return res.status(413).json({
        error:
          "This is too large. The limit is " + error.limit / 1024 ** 2 + " MB.",
      });
    if (error?.status >= 400 && error.status < 500)
      return res.status(400).json({ error: "Invalid input." });
    // The code only. A message could repeat client text in the log.
    console.error("Project storage failed:", error?.code ?? error?.name);
    res.status(500).json({
      error:
        "The project could not be saved or loaded. Copy your work and retry.",
    });
  }) as express.ErrorRequestHandler);
  return router;
}
