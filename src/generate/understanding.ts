import type { Claim, Span } from "../types";
import type { GateStatus, VerificationSummary } from "../verify/qualityGate";
import { eligible } from "../verify/eligibility";
import { anchored } from "../extract";

export const understandingOutcomes = [
  "correct",
  "correct_with_changes",
  "incorrect",
  "undecided",
] as const;
export type UnderstandingResponse = {
  outcome: (typeof understandingOutcomes)[number];
  correction?: string;
};
export type UnderstandingCheck = {
  id: string;
  requirementIds: string[];
  category: Claim["category"];
  statement: string;
  evidence: Span[];
  verificationStatus: GateStatus;
  requiresScopeApproval: true;
  status: "awaiting_response" | UnderstandingResponse["outcome"];
  basis: string;
  history: UnderstandingResponse[];
};

// Bind a response to the exact interpretation and source locations displayed.
const basis = (c: Claim) =>
  JSON.stringify([
    c.id,
    c.category,
    c.value,
    c.status,
    c.conflict,
    c.decision,
    c.withheld,
    c.question,
    c.evidence,
  ]);

export function understandingChecks(
  source: string,
  claims: Claim[],
  verification: VerificationSummary,
): UnderstandingCheck[] {
  const length = Array.from(source).length;
  return claims
    .filter(
      (c) =>
        c.status !== "Missing" &&
        c.evidence.length > 0 &&
        c.evidence.every((e) => Number.isInteger(e.start) && Number.isInteger(e.end) &&
          e.start >= 0 && e.end > e.start && e.end <= length && anchored(source, e)),
    )
    .map((c) => {
      const verified = verification.byClaim[c.id]?.status ?? "failed";
      const settled = eligible(c) && verified === "passed";
      return {
        id: `UV-${c.id}`,
        requirementIds: [c.id],
        category: c.category,
        statement: settled
          ? `We understand: ${c.value}. Is this accurate?`
          : `This passage is still unresolved: “${c.evidence.map((e) => e.quote).join(" / ")}”. What should it mean for the brief?`,
        evidence: c.evidence.map((e) => ({ ...e })),
        verificationStatus: verified,
        requiresScopeApproval: true,
        status: "awaiting_response",
        basis: basis(c),
        history: [],
      };
    });
}

// A response records feedback only. Corrections need the existing analysis,
// evidence and approval workflow before becoming actionable requirements.
export function respondToUnderstanding(
  checks: UnderstandingCheck[],
  id: string,
  response: UnderstandingResponse,
  currentClaims: Claim[],
) {
  const matches = checks.filter((c) => c.id === id);
  if (matches.length !== 1)
    throw new Error("Unknown or duplicate understanding check.");
  const check = matches[0];
  const current = currentClaims.filter((c) =>
    check.requirementIds.includes(c.id),
  );
  if (current.length !== 1 || basis(current[0]) !== check.basis)
    throw new Error(
      "The requirement changed. Regenerate the understanding check before responding.",
    );
  if (!understandingOutcomes.includes(response.outcome))
    throw new Error("Unknown understanding response.");
  const correction = response.correction?.trim();
  if (
    response.outcome === "correct_with_changes" &&
    (!correction || correction.length > 2000)
  )
    throw new Error("Provide a correction between 1 and 2000 characters.");
  if (
    response.outcome !== "correct_with_changes" &&
    response.correction !== undefined
  )
    throw new Error("Corrections belong to the correct_with_changes response.");
  const recorded: UnderstandingResponse = {
    outcome: response.outcome,
    ...(correction ? { correction } : {}),
  };
  const changed =
    response.outcome !== "correct" || check.verificationStatus !== "passed";
  const affected =
    changed && current[0].conflict
      ? currentClaims.filter((c) => c.conflict === current[0].conflict)
      : current;
  return {
    checks: checks.map((c) =>
      c.id === id
        ? { ...c, status: response.outcome, history: [...c.history, recorded] }
        : c,
    ),
    affectedRequirementIds: affected.map((c) => c.id),
    affectedDecisionIds: [
      ...new Set(affected.flatMap((c) => (c.decision ? [c.decision] : []))),
    ],
    requiresReconciliation: changed,
    requiresScopeApproval: true as const,
  };
}
