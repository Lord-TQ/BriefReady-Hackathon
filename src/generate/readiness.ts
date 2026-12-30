import type { Claim } from "../types";
import type { DependencyGraph, WorkItemLike } from "./dependencies";
import type { GateStatus, VerificationSummary } from "../verify/qualityGate";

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
 * Minimal adapter for Madhur's future explicit approval contract.
 * Missing or stale approval data ALWAYS fails closed to "Awaiting approval".
 */
export type ApprovalRecord = {
  targetId: string;
  revision: number;
  approvedBy: string;
  approvedAt: string;
  status: "approved" | "rejected" | "revoked";
};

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
  currentRevision?: number;
  approvals?: ApprovalRecord[];
};

const isWorkClaim = (c: Claim) =>
  c.category === "Deliverable" || c.category === "Feature";

function latestRecord(
  records: readonly ApprovalRecord[],
): ApprovalRecord | undefined {
  if (!records.length) return undefined;
  return records.reduce((latest, curr) => {
    const latestTs = Date.parse(latest.approvedAt);
    const currTs = Date.parse(curr.approvedAt);
    if (
      !Number.isNaN(latestTs) &&
      !Number.isNaN(currTs) &&
      currTs !== latestTs
    ) {
      return currTs > latestTs ? curr : latest;
    }
    return curr;
  });
}

function findApproval(
  task: WorkItemLike,
  approvals: ApprovalRecord[] | undefined,
): ApprovalRecord | undefined {
  if (!approvals?.length) return undefined;
  const exact = approvals.filter((a) => a.targetId === task.id);
  if (exact.length > 0) return latestRecord(exact);
  const byClaim = approvals.filter((a) => a.targetId === task.claimId);
  return latestRecord(byClaim);
}

/**
 * Evaluate each task's development readiness independently.
 * A task is "Ready for development" ONLY when:
 * 1. Its source claim is a positive Confirmed Deliverable/Feature
 * 2. Quality gate status is "passed"
 * 3. Zero unresolved hard dependencies block it
 * 4. An explicit ApprovalRecord exists for the current revision
 *
 * A blocked task (e.g., checkout) never blocks unrelated approved work (e.g., contact form).
 */
export function evaluateReadiness(
  claims: Claim[],
  workItems: WorkItemLike[],
  verification: VerificationSummary,
  dependencies: DependencyGraph,
  options: EvaluateReadinessOptions = {},
): TaskReadiness[] {
  const claimMap = new Map(claims.map((c) => [c.id, c]));
  const currentRevision = options.currentRevision ?? 1;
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
    const claim = claimMap.get(task.claimId);
    const ver = verification.byClaim[task.claimId] ?? {
      claimId: task.claimId,
      status: "failed" as GateStatus,
      reasons: ["Missing verification outcome."],
    };
    const blockers = dependencies.byTask[task.id]?.hardBlockers ?? [];

    if (!claim || !isWorkClaim(claim)) {
      return {
        id: task.id,
        claimId: task.claimId,
        kind: "Task",
        title: task.task,
        state: "Verification failed",
        reason:
          "Item is not backed by a positive Deliverable or Feature claim.",
        hardBlockers: blockers,
        verificationStatus: "failed",
      };
    }

    if (ver.status === "failed") {
      return {
        id: task.id,
        claimId: task.claimId,
        kind: "Task",
        title: task.task,
        state: "Verification failed",
        reason: ver.reasons.join(" "),
        hardBlockers: blockers,
        verificationStatus: ver.status,
      };
    }

    if (claim.status !== "Confirmed" || ver.status === "needs_clarification") {
      return {
        id: task.id,
        claimId: task.claimId,
        kind: "Task",
        title: task.task,
        state: "Awaiting clarification",
        reason:
          ver.reasons.join(" ") ||
          claim.reason ||
          "Claim needs client clarification before approval.",
        hardBlockers: blockers,
        verificationStatus: ver.status,
      };
    }

    if (blockers.length > 0) {
      return {
        id: task.id,
        claimId: task.claimId,
        kind: "Task",
        title: task.task,
        state: "Blocked by dependency",
        reason: `Waiting on unresolved decision${blockers.length === 1 ? "" : "s"}: ${blockers.join(", ")}.`,
        hardBlockers: blockers,
        verificationStatus: ver.status,
      };
    }

    if (ver.status === "human_review") {
      return {
        id: task.id,
        claimId: task.claimId,
        kind: "Task",
        title: task.task,
        state: "Awaiting clarification",
        reason:
          ver.reasons.join(" ") ||
          "Reviewer check required before development approval.",
        hardBlockers: blockers,
        verificationStatus: ver.status,
      };
    }

    const approval = findApproval(task, options.approvals);
    if (!approval) {
      return {
        id: task.id,
        claimId: task.claimId,
        kind: "Task",
        title: task.task,
        state: "Awaiting approval",
        reason:
          "Confirmed and verified, but no explicit client approval record exists for this revision.",
        hardBlockers: blockers,
        verificationStatus: ver.status,
      };
    }

    if (approval.status !== "approved") {
      return {
        id: task.id,
        claimId: task.claimId,
        kind: "Task",
        title: task.task,
        state: "Awaiting approval",
        reason: `Approval status is "${approval.status}" and must be re-approved.`,
        hardBlockers: blockers,
        verificationStatus: ver.status,
        approvedRevision: approval.revision,
      };
    }

    if (approval.revision !== currentRevision) {
      return {
        id: task.id,
        claimId: task.claimId,
        kind: "Task",
        title: task.task,
        state: "Awaiting approval",
        reason: `Approval covers revision ${approval.revision}, but current revision is ${currentRevision}.`,
        hardBlockers: blockers,
        verificationStatus: ver.status,
        approvedRevision: approval.revision,
      };
    }

    return {
      id: task.id,
      claimId: task.claimId,
      kind: "Task",
      title: task.task,
      state: "Ready for development",
      reason: `Verified and approved by ${approval.approvedBy} at revision ${approval.revision}.`,
      hardBlockers: [],
      verificationStatus: ver.status,
      approvedRevision: approval.revision,
    };
  });
}
