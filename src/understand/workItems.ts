import type { Claim } from "../types";
import { classify, describeWork } from "./classification";
import { negative } from "../extract";

// Derive provisional items only. Approval and dependency decisions live downstream.
export function understand(source: string, claims: Claim[]) {
  const workItems = claims.flatMap((c) => {
    if (
      !["Feature", "Deliverable"].includes(c.category) ||
      c.status === "Missing" ||
      !c.evidence.length
    )
      return [];
    // Split explicit coordinated actions. Never promote uncertain fragments.
    const actions = c.value.split(
      /\s+(?:and|then)\s+(?=(?:fix|repair|add|integrate|build|create|redesign|optimi[sz]e)\s)/i,
    );
    const parts = negative.test(c.value) ? [c.value] : actions;
    return parts.map((task, i) => ({
      id: "W-" + c.id + (parts.length > 1 ? "-" + (i + 1) : ""),
      claimId: c.id,
      task,
      status: c.status,
      evidence: c.evidence,
      ...describeWork(task),
    }));
  });
  const constraintIds = claims
    .filter(
      (c) =>
        ["Budget", "Timeline", "Constraint", "Exclusion"].includes(
          c.category,
        ) && c.evidence.length,
    )
    .map((c) => c.id);
  return { classification: classify(source, claims), workItems, constraintIds };
}
