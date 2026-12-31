import type { Result } from "./types";
import type { Part } from "./origin";
import type { CodebaseContext } from "./understand/codeContract";
export type Snapshot = {
  source: string;
  sourceRevision: number;
  result?: Result;
  origin?: Part[];
  previousOrigin?: Part[];
  flagged: string[];
  checked: string[];
  skipped: string[];
  fresh: string[];
  edits: Record<string, string>;
  past: { result: Result; flagged: string[]; edits: Record<string, string> }[];
  drafts: Record<string, { choice: string; comment: string }>;
  insightPlan?: import("./InsightPlan").Plan;
  followup: string;
};
export type Saved = {
  parentId?: string | null;
  id: string;
  version: number;
  name: string;
  role: "owner" | "developer";
  state?: Snapshot | null;
};
// The list also covers projects this browser reviews as a client.
export type Listed = Omit<Saved, "role" | "state"> & {
  role: Saved["role"] | "client";
  openCount?: number | null;
  approvedScope?: number | null;
  pending?: number;
  inbox?: number;
  updatedAt?: string;
};
type Entry = {
  number: number;
  repository: CodebaseContext["repository"];
  createdAt: string;
};
export function publicRepo(value: string) {
  const m =
    /^https:\/\/github\.com\/([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/([\w-][\w.-]{0,99})\/?$/i.exec(
      value.trim(),
    );
  if (!m || m[1].includes("--")) return "";
  return "https://github.com/" + m[1] + "/" + m[2].replace(/\.git$/i, "");
}
export async function api(path: string, init: RequestInit = {}) {
  const signal = AbortSignal.timeout(75000);
  const r = await fetch("/api/projects" + path, {
    ...init,
    signal: init.signal ? AbortSignal.any([signal, init.signal]) : signal,
  });
  if (r.status === 204) return true;
  const body = await r.json().catch(() => null);
  if (!r.ok)
    throw Error(
      r.status === 409 && path.endsWith("/compare")
        ? (body?.error ?? "Choose snapshots from one repository.")
        : r.status === 409 &&
            init.method === "PATCH" &&
            !path.includes("/records")
          ? "Project changed in another tab. Keep your edits as a new project or reload the saved version."
          : r.status === 413
            ? "Upload or project exceeds server limits."
            : r.status === 429
              ? "Too many requests. Retry in a minute."
              : typeof body?.error === "string"
                ? body.error
                : "Project service unavailable. Retry.",
    );
  if (!body)
    throw Error("Incomplete response. Check saved projects before retrying.");
  return body;
}
function listed(s: Listed) {
  return (
    s &&
    /^[0-9a-f-]{36}$/i.test(s.id) &&
    Number.isInteger(s.version) &&
    typeof s.name === "string" &&
    ["owner", "developer", "client"].includes(s.role)
  );
}
const saved = (s: Saved) =>
  listed(s) && ["owner", "developer"].includes(s.role);
let starting: Promise<Listed[]> | undefined;
export function listProjects() {
  return (starting ??= (async () => {
    const list = await api("");
    if (!Array.isArray(list)) throw Error("Invalid project list.");
    return list.filter(listed);
  })().finally(() => {
    starting = undefined;
  }));
}
export async function restore(id: string): Promise<Saved> {
  const value = await api("/" + id);
  if (
    !saved(value) ||
    value.id !== id ||
    (value.state != null && typeof value.state.source !== "string")
  )
    throw Error("Unable to restore this project.");
  return value;
}
export async function saveProject(
  name: string,
  state: Snapshot,
  prior?: Saved,
): Promise<Saved> {
  if (!prior) await listProjects();
  const s = await api(prior ? "/" + prior.id : "", {
    method: prior ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, state, version: prior?.version }),
  });
  if (!saved(s) || (prior && s.id !== prior.id))
    throw Error("Save could not be confirmed. Check Projects.");
  return { ...s, state };
}
export async function historyFor(id: string): Promise<Entry[]> {
  const data = await api("/" + id + "/scans");
  if (
    !Array.isArray(data) ||
    data.some(
      (x) =>
        !Number.isInteger(x?.number) || typeof x.repository?.id !== "string",
    )
  )
    throw Error("Invalid scan history.");
  return data;
}
function context(c: CodebaseContext) {
  if (
    c?.version !== 2 ||
    typeof c.repository?.id !== "string" ||
    typeof c.request !== "string" ||
    !c.coverage ||
    ![
      c.inventory,
      c.observed,
      c.api,
      c.architecture,
      c.constraints,
      c.technology,
      c.database,
      c.candidates,
      c.features,
      c.mappings,
      c.warnings,
      c.intents,
      c.review?.interpretations,
    ].every(Array.isArray) ||
    c.mappings.some((x) => !Array.isArray(x?.matches)) ||
    c.features.some((x) => !Array.isArray(x?.evidence))
  )
    throw Error("Incomplete scan response. Check history or retry.");
  return c;
}
export async function readScan(id: string, n: number) {
  return context(await api("/" + id + "/scans/" + n));
}
export async function submitScan(
  id: string,
  input: File | string,
  signal: AbortSignal,
  consent = false,
) {
  const zip = typeof input !== "string";
  const reply = await api("/" + id + "/scans", {
    method: "POST",
    signal,
    headers: {
      ...(consent ? { "X-Code-Review-Consent": "yes" } : {}),
      "Content-Type": zip ? "application/zip" : "application/json",
    },
    body: zip ? input : JSON.stringify({ url: input }),
  });
  return { context: context(reply.context), number: Number(reply.number) };
}
export function explain(e: unknown) {
  return e instanceof Error
    ? e.name === "TimeoutError"
      ? "Request timed out. Check saved scans before retrying."
      : e.name === "AbortError"
        ? "Stopped waiting. The server may still save the scan."
        : e.message
    : "Connection failed. Retry.";
}
