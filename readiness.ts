import type express from "express";
import type { Guard } from "./projects";
import { openCount, type ProjectState } from "./projectState";
import { current } from "./records";
import type { Entry, Store } from "./store";
import { buildDependencyGraph } from "./src/generate/dependencies";
import {
  evaluateReadiness,
  identity,
  type ApprovalRecord,
} from "./src/generate/readiness";
import type { Claim } from "./src/types";
import { understand } from "./src/understand/workItems";
import { eligible, isWork, standing } from "./src/verify/eligibility";
import { byGemini, verifyClaims } from "./src/verify/qualityGate";

type Edits = Record<string, string>;
export type DecidedScope = Pick<Entry, "number" | "status" | "decidedAt"> & {
  claims: Claim[];
  edits: Edits;
};
const work = "Scope of work";
// The tasks in a scope, in the client's words. A task the developer edited out
// of the text was never shown to the client.
const offered = (claims: Claim[], edits: Edits) =>
  new Set(
    claims
      .filter((c) => isWork(c) && eligible(c))
      .filter((c) => !(work in edits) || edits[work].includes(c.value))
      .map(identity),
  );
// Everything the tasks were agreed under: budget, dates, limits, exclusions,
// and the developer's own wording of them.
const terms = (claims: Claim[], edits: Edits) =>
  JSON.stringify([
    claims
      .filter((c) => !isWork(c) && eligible(c))
      .map(identity)
      .sort(),
    Object.entries(edits)
      .filter(([title]) => title !== work)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  ]);
const same = (a: Set<string>, b: Set<string>) =>
  a.size === b.size && [...a].every((x) => b.has(x));

// Turn the client's decisions on whole scopes into one record for each task as
// it stands now. Pass the decided scopes newest first.
//
// - Only the newest approved scope counts. It replaces every earlier one, and
//   taking it back does not bring an earlier one back.
// - It covers a task only while the wording and all agreed terms are the same.
// - Rejecting that same scope later stops its tasks. Rejecting a proposal with
//   changes leaves what was already approved alone.
export function approvals(
  { claims, edits }: { claims: Claim[]; edits: Edits },
  scopes: Iterable<DecidedScope>,
  { revision, project }: { revision: number; project: string },
): { records: ApprovalRecord[]; note?: string } {
  const now = offered(claims, edits);
  const agreed = terms(claims, edits);
  const refused: DecidedScope[] = [];
  let basis: DecidedScope | undefined;
  for (const scope of scopes) {
    if (scope.status !== "rejected") {
      basis = scope;
      break;
    }
    refused.push(scope);
  }
  const record = (scope: DecidedScope, status: ApprovalRecord["status"]) => {
    const shown = offered(scope.claims, scope.edits);
    const others = new Set(scope.claims.filter(eligible).map(identity));
    return claims
      .filter((c) =>
        isWork(c)
          ? now.has(identity(c)) && shown.has(identity(c))
          : eligible(c) && others.has(identity(c)),
      )
      .map((c) => ({
        targetId: c.id,
        identity: identity(c),
        project,
        revision,
        approvedBy: "the client (scope " + scope.number + ")",
        approvedAt: scope.decidedAt ?? "",
        status,
      }));
  };
  if (!basis)
    return { records: refused.length ? record(refused[0], "rejected") : [] };
  if (basis.status === "revoked") return { records: record(basis, "revoked") };
  const approved = offered(basis.claims, basis.edits);
  const settled = terms(basis.claims, basis.edits);
  const again = refused.find(
    (scope) =>
      same(offered(scope.claims, scope.edits), approved) &&
      terms(scope.claims, scope.edits) === settled,
  );
  if (again) return { records: record(again, "rejected") };
  if (settled !== agreed)
    return {
      records: [],
      note:
        "The budget, dates or other agreed terms have changed since the client approved scope " +
        basis.number +
        ".",
    };
  return { records: record(basis, "approved") };
}

export function readinessRoutes(
  router: express.Router,
  store: Store,
  only: Guard,
) {
  function* decided(id: string): Generator<DecidedScope> {
    for (const { number, kind, status, decidedAt } of store.records(id)) {
      if (
        kind !== "scope" ||
        !["approved", "rejected", "revoked"].includes(status)
      )
        continue;
      const { claims, edits = {} } = store.record(id, number)!.content;
      yield { number, status, decidedAt, claims, edits };
    }
  }
  // Worked out from the saved analysis and the client's decisions each time, so
  // it is never out of date and a browser cannot send its own answer.
  router.get("/:id/readiness", only("owner", "developer"), (req, res) => {
    const id = req.params.id as string;
    const saved = store.get(res.locals.workspace, id)!;
    const state = saved.state && (JSON.parse(saved.state) as ProjectState);
    if (!state || openCount(state) === null)
      return res.status(409).json({
        error: "Analyse and save the current request first.",
      });
    const { source, warnings, mode } = state.result!;
    // Some checks read the source once per quote, and a finding's cost can grow
    // with the square of its length. The limit is far beyond a real request and
    // keeps the check to about two seconds.
    const cost = state.result!.claims.reduce(
      (sum, { value, evidence }) =>
        sum + value.length ** 2 / 4 + source.length * (evidence.length + 1),
      0,
    );
    // Each open decision is compared with each task.
    const found = state.result!.claims;
    const pairs =
      found.filter((c) => c.status !== "Confirmed").length *
      found.filter(isWork).length;
    if (cost > 150_000_000 || pairs > 20_000)
      return res
        .status(422)
        .json({ error: "This project is too large to check." });
    const claims = current(state);
    const { workItems } = understand(source, claims);
    const { boosts: _, ...dependencies } = buildDependencyGraph(
      claims,
      workItems,
      [],
      source,
    );
    const verification = verifyClaims(source, claims, warnings, {
      reviewed: byGemini(mode),
    });
    const { records, note } = approvals(
      { claims, edits: state.edits },
      decided(id),
      { revision: state.sourceRevision, project: id },
    );
    const tasks = evaluateReadiness(
      claims,
      workItems,
      verification,
      dependencies,
      {
        currentRevision: state.sourceRevision,
        approvals: records,
        project: id,
      },
    ).map((task) =>
      note && task.state === "Awaiting approval"
        ? { ...task, reason: note }
        : task,
    );
    res.json({
      version: saved.version,
      sourceRevision: state.sourceRevision,
      approvedScope: saved.approvedScope,
      tasks,
      // The same finding can be confirmed, verified, approved or ready, and
      // each means something different.
      requirements: claims.map((c) => {
        const own = tasks.filter((task) => task.claimId === c.id);
        return {
          id: c.id,
          category: c.category,
          value: c.value,
          reason: c.reason,
          ...standing(
            c,
            verification,
            records.some((r) => r.targetId === c.id && r.status === "approved"),
            own.length > 0 &&
              own.every((task) => task.state === "Ready for development"),
          ),
        };
      }),
      dependencies,
    });
  });
}
