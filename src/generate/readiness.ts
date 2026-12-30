import type { Claim } from "../types";
import type { DependencyGraph, WorkItemLike } from "./dependencies";
import { eligible, isWork as isWorkClaim } from "../verify/eligibility";
import type { GateStatus, VerificationSummary } from "../verify/qualityGate";
import { restates } from "../verify/support";

/**
 * Matches the status labels already rendered by Shreya's Insights UI.
 */
export type ReadinessState =
  | "Ready for development"
  | "Awaiting clarification"
  | "Blocked by dependency"
  | "Awaiting approval"
  | "Verification failed";

/**
 * One client decision about one task or requirement. The server derives these
 * from its own records (`readiness.ts` in the root). Never accept them from a
 * browser. Missing, unreadable or stale data ALWAYS fails closed to
 * "Awaiting approval".
 */
export type ApprovalRecord = {
  // A task id, or the id of the requirement behind it.
  targetId: string;
  // What was approved, from `identity()`. Each analysis numbers its findings
  // again, so an id alone cannot show which requirement the client saw.
  identity?: string;
  // Compared with `options.project` when that is given.
  project?: string;
  // The source revision this decision is known to cover.
  revision: number;
  approvedBy: string;
  approvedAt: string;
  status: "approved" | "rejected" | "revoked";
};

// The requirement in the client's own words, whatever its number is now.
export const identity = ({ category, value, evidence }: Claim) =>
  JSON.stringify([category, value, evidence.map((e) => e.quote)]);

export type TaskReadiness = {
  id: string;
  claimId: string;
  kind: "Task";
  title: string;
  state: ReadinessState;
  reason: string;
  hardBlockers: string[];
  verificationStatus: GateStatus;
  approvedRevision?: number;
};

export type EvaluateReadinessOptions = {
  // Without it, no approval can be shown to be current.
  currentRevision?: number;
  approvals?: ApprovalRecord[];
  project?: string;
  // For tests. Approvals from the future are not believed.
  now?: number;
};

const iso =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const readable = (a: ApprovalRecord, now: number) =>
  ["approved", "rejected", "revoked"].includes(a.status) &&
  Number.isInteger(a.revision) &&
  !!a.approvedBy?.trim() &&
  iso.test(a.approvedAt) &&
  // Allow for clocks that differ a little.
  Date.parse(a.approvedAt) <= now + 5 * 60_000;

/**
 * Decide whether the client's records allow a task to start.
 *
 * Precedence between approvals of a task and of its requirement:
 * 1. A record that cannot be read blocks the task at either level.
 * 2. The newest decision counts at each level. At the same moment, a refusal
 *    beats an approval.
 * 3. A rejection or revocation at either level blocks the task. Approving the
 *    task does not undo a revoked requirement. Approve the requirement again.
 * 4. Otherwise one current approval, at either level, is enough.
 */
function decide(
  task: WorkItemLike,
  claim: Claim,
  {
    approvals = [],
    currentRevision,
    project,
    now = Date.now(),
  }: EvaluateReadinessOptions,
): { approval?: ApprovalRecord; reason: string } {
  const own = identity(claim);
  const named = approvals.filter(
    (a) =>
      (a.targetId === task.id || a.targetId === claim.id) &&
      (project === undefined || a.project === project),
  );
  // An older requirement may have used this id.
  const about = named.filter(
    (a) => a.identity === undefined || a.identity === own,
  );
  if (!about.length)
    return {
      reason: named.length
        ? "The client approved an earlier version of this requirement."
        : "Confirmed and verified, but no explicit client approval record exists for this revision.",
    };
  if (about.some((a) => !readable(a, now)))
    return { reason: "An approval record is incomplete or has a wrong date." };
  const latest = [task.id, claim.id].flatMap((id) => {
    const level = about.filter((a) => a.targetId === id);
    const at = Math.max(...level.map((a) => Date.parse(a.approvedAt)));
    const last = level.filter((a) => Date.parse(a.approvedAt) === at);
    return last.find((a) => a.status !== "approved") ?? last.slice(-1);
  });
  const refused = latest.find((a) => a.status !== "approved");
  if (refused)
    return {
      approval: refused,
      reason: `Approval status is "${refused.status}" and must be re-approved.`,
    };
  const approval =
    latest.find((a) => a.revision === currentRevision && a.identity) ??
    latest[0];
  if (approval.revision !== currentRevision)
    return {
      approval,
      reason: `Approval covers revision ${approval.revision}, but current revision is ${currentRevision ?? "unknown"}.`,
    };
  if (!approval.identity)
    return {
      approval,
      reason: "The approval does not say which wording it covers.",
    };
  return { approval, reason: "" };
}

/**
 * Evaluate each task's development readiness independently.
 * A task is "Ready for development" ONLY when:
 * 1. Its requirement is a positive Confirmed Deliverable/Feature, and the task
 *    itself is confirmed and says the same thing
 * 2. Quality gate status is "passed"
 * 3. The dependency graph knows the task and no hard dependency is unresolved
 * 4. An explicit ApprovalRecord covers this wording at the current revision
 *
 * A blocked task (e.g., checkout) never blocks unrelated approved work (e.g., contact form).
 */
export function evaluateReadiness(
  claims: Claim[],
  workItems: WorkItemLike[],
  verification: VerificationSummary,
  dependencies: Pick<DependencyGraph, "byTask">,
  options: EvaluateReadinessOptions = {},
): TaskReadiness[] {
  const tasks: WorkItemLike[] = workItems.length
    ? workItems
    : claims
        .filter((c) => isWorkClaim(c) && c.status !== "Missing")
        .map((c) => ({
          id: `W-${c.id}`,
          claimId: c.id,
          task: c.value,
          status: c.status,
        }));

  return tasks.map((task): TaskReadiness => {
    // Two findings with one id could borrow each other's result.
    const [claim, ...others] = claims.filter((c) => c.id === task.claimId);
    const ver = verification.byClaim[task.claimId];
    const known = dependencies.byTask[task.id];
    const blockers = known?.hardBlockers ?? [];
    const result = (
      state: ReadinessState,
      reason: string,
      more: Partial<TaskReadiness> = {},
    ): TaskReadiness => ({
      id: task.id,
      claimId: task.claimId,
      kind: "Task",
      title: task.task,
      state,
      reason,
      hardBlockers: blockers,
      verificationStatus: ver?.status ?? "failed",
      ...more,
    });
    const rejected = (reason: string) =>
      result("Verification failed", reason, { verificationStatus: "failed" });

    if (!claim || others.length || !isWorkClaim(claim))
      return rejected(
        "Item is not backed by a positive Deliverable or Feature claim.",
      );
    if (!ver) return rejected("Missing verification outcome.");
    if (ver.status === "failed") return rejected(ver.reasons.join(" "));
    if (!eligible(claim) || ver.status === "needs_clarification")
      return result(
        "Awaiting clarification",
        ver.reasons.join(" ") ||
          claim.reason ||
          "Claim needs client clarification before approval.",
      );
    if (task.status !== "Confirmed")
      return result(
        "Awaiting clarification",
        "This task still needs client clarification.",
      );
    if (!restates(task.task, claim))
      return rejected("The task does not match its requirement.");
    if (!known || known.taskId !== task.id || known.claimId !== claim.id)
      return result(
        "Blocked by dependency",
        "Dependency information for this task is missing.",
      );
    if (blockers.length)
      return result(
        "Blocked by dependency",
        `Waiting on unresolved decision${blockers.length === 1 ? "" : "s"}: ${blockers.join(", ")}.`,
      );
    if (ver.status !== "passed")
      return result(
        "Awaiting clarification",
        ver.reasons.join(" ") ||
          "Reviewer check required before development approval.",
      );

    const { approval, reason } = decide(task, claim, options);
    if (!approval || reason)
      return result("Awaiting approval", reason, {
        approvedRevision: approval?.revision,
      });
    return result(
      "Ready for development",
      `Verified and approved by ${approval.approvedBy} at revision ${approval.revision}.`,
      { approvedRevision: approval.revision },
    );
  });
}
