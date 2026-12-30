import type { Claim } from "../types";
import {
  verifier,
  type VerificationSummary,
  type VerifyOptions,
} from "./qualityGate";

// The one rule for what may appear as agreed scope, in every brief, checklist,
// handoff, approval and readiness check.
export const eligible = (c: Claim) => c.status === "Confirmed" && !c.withheld;
export const isWork = (c: Claim) =>
  c.category === "Deliverable" || c.category === "Feature";
export const actionable = (c: Claim) => isWork(c) && eligible(c);

const short = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 100);
// Reopen findings that look confirmed but are not backed by the client's words.
// They stay in the list with the reason, so a person can correct them.
export function enforcer(source: string, options: VerifyOptions = {}) {
  const verify = verifier(source, options);
  return (c: Claim): Claim => {
    if (c.status !== "Confirmed") return c;
    const { status, reasons } = verify(c);
    if (status === "passed") return c;
    const quote = short(c.evidence[0]?.quote ?? "");
    return {
      ...c,
      status: "Unclear",
      withheld: status,
      reason: reasons.join(" "),
      // A wrong value must not be put to the client as if they had said it.
      question:
        status === "failed" && quote
          ? "What do you need for “" + quote + "”?"
          : "Can you confirm “" + short(c.value) + "”?",
      localizedQuestion: undefined,
      affects: undefined,
      priority: undefined,
      basePriority: undefined,
    };
  };
}
export const enforce = (
  source: string,
  claims: Claim[],
  options?: VerifyOptions,
) => claims.map(enforcer(source, options));

// Five different things that are easy to mistake for one another.
export type Standing = {
  // The client's words were read as a decision, not a doubt or a gap.
  confirmed: boolean;
  // Every quote is exact.
  grounded: boolean;
  // The quote also supports the finding's facts and meaning.
  verified: boolean;
  // The client approved a scope with this finding, and it still holds.
  approved: boolean;
  // Work that can start now.
  ready: boolean;
};
export function standing(
  claim: Claim,
  { byClaim }: VerificationSummary,
  approved: boolean,
  ready: boolean,
): Standing {
  const confirmed = eligible(claim);
  const verified = confirmed && byClaim[claim.id]?.status === "passed";
  return {
    confirmed,
    grounded:
      claim.evidence.length > 0 &&
      !byClaim[claim.id]?.reasons.some((r) => /does not match exact/.test(r)),
    verified,
    approved: verified && approved,
    ready: verified && approved && ready,
  };
}
