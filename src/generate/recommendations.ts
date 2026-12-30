import type { Claim, Span } from "../types";
import { excludes } from "../facts";
import { actionable, eligible } from "../verify/eligibility";
import type { VerificationSummary } from "../verify/qualityGate";

export type RecommendationOption = {
  solution: string;
  benefit: string;
  limitation: string;
  complexity: "lower" | "moderate";
};
export type Recommendation = {
  id: string;
  requirementIds: string[];
  solution: string;
  reason: string;
  alternatives: RecommendationOption[];
  evidence: Array<{ claimId: string; span: Span }>;
  assumptionIds: string[];
  requiredDecision: string;
  status: "suggested" | "selected" | "rejected";
  requiresScopeApproval: true;
};
export type Assumption = {
  id: string;
  recommendationId: string;
  requirementIds: string[];
  kind: "technical_assumption";
  statement: string;
  reason: string;
  status: "pending" | "confirmed" | "rejected";
};
export type Advice = {
  recommendations: Recommendation[];
  assumptions: Assumption[];
};

// Advice is derived from current verified facts. It never appends claims or
// tasks, changes approvals, or claims that an assumed capability already works.
export function recommend(
  claims: Claim[],
  verification: VerificationSummary,
): Advice {
  const trusted = claims.filter(
    (c) => eligible(c) && verification.byClaim[c.id]?.status === "passed",
  );
  const exclusions = trusted.filter((c) => c.category === "Exclusion");
  const allowed = (solution: string) =>
    !exclusions.some((c) => excludes(c.value, solution));
  const advice: Advice = { recommendations: [], assumptions: [] };
  const add = (
    kind: string,
    claim: Claim,
    options: RecommendationOption[],
    reason: string,
    assumption: string,
    requiredDecision: string,
    context: Claim[] = [],
  ) => {
    const alternatives = options.filter((o) => allowed(o.solution));
    if (!alternatives.length) return;
    const id = `REC-${kind}-${claim.id}`;
    const assumptionId = `ASM-${kind}-${claim.id}`;
    advice.recommendations.push({
      id,
      requirementIds: [claim.id],
      solution: alternatives[0].solution,
      reason,
      alternatives,
      evidence: [claim, ...context].flatMap((c) =>
        c.evidence.map((span) => ({ claimId: c.id, span: { ...span } })),
      ),
      assumptionIds: [assumptionId],
      requiredDecision,
      status: "suggested",
      requiresScopeApproval: true,
    });
    advice.assumptions.push({
      id: assumptionId,
      recommendationId: id,
      requirementIds: [claim.id],
      kind: "technical_assumption",
      statement: assumption,
      reason:
        "This is a prerequisite to the suggested approach, not a fact established by the source.",
      status: "pending",
    });
  };
  // One contextual suggestion per category keeps the output small.
  for (const claim of trusted.filter(actionable)) {
    if (exclusions.some((c) => excludes(c.value, claim.value))) continue;
    const has = (kind: string) =>
      advice.recommendations.some((r) => r.id.startsWith(`REC-${kind}-`));
    if (
      !has("contact") &&
      /\b(?:contact form|enquir\w*|contact (?:us|me|our|the business))\b/i.test(
        claim.value,
      )
    ) {
      add(
        "contact",
        claim,
        [
          {
            solution: "Contact form",
            benefit: "Collect structured enquiries on the website.",
            limitation:
              "Requires submission handling, spam protection and delivery checks.",
            complexity: "moderate",
          },
          {
            solution: "Email link",
            benefit: "Offers a simple route to send an enquiry.",
            limitation:
              "Depends on the visitor's email setup and gives less structured messages.",
            complexity: "lower",
          },
          {
            solution: "WhatsApp link",
            benefit: "Offers direct messaging for visitors who use WhatsApp.",
            limitation:
              "Depends on an external platform and a business contact number.",
            complexity: "lower",
          },
        ],
        "The verified request asks for customer enquiries or contact functionality.",
        "The business has an agreed recipient and a process for responding to enquiries.",
        "Which contact approach should be proposed, and who will receive enquiries?",
      );
    }
    if (!has("login") && /\b(?:login|sign[- ]?in)\b/i.test(claim.value)) {
      const existing = trusted.filter(
        (c) =>
          c.category === "Context" &&
          /\b(?:login|sign[- ]?in|authentication)\b/i.test(c.value),
      );
      if (existing.length)
        add(
          "login",
          claim,
          [
            {
              solution:
                "Preserve existing sign-in while evaluating the requested login option",
              benefit:
                "Keeps existing users' access in view during integration planning.",
              limitation:
                "Requires decisions on account linking and duplicate identities.",
              complexity: "moderate",
            },
            {
              solution: "Plan an explicit sign-in replacement",
              benefit:
                "Offers one intended sign-in route if the client requests replacement.",
              limitation:
                "Requires a migration and recovery plan for existing users.",
              complexity: "moderate",
            },
          ],
          "The request adds login functionality and verified context identifies existing authentication.",
          "The existing authentication design can support the chosen integration or migration approach.",
          "Should the requested provider coexist with existing sign-in or replace it?",
          existing,
        );
    }
    if (
      !has("performance") &&
      /\b(?:slow|speed|performance|optimi[sz]\w*|load\w*)\b/i.test(
        claim.value + " " + claim.evidence.map((e) => e.quote).join(" "),
      )
    ) {
      add(
        "performance",
        claim,
        [
          {
            solution:
              "Measure the affected workflow before choosing an optimization",
            benefit:
              "Helps identify which change addresses the reported slowdown.",
            limitation:
              "Requires reproducible conditions and access to representative measurements.",
            complexity: "lower",
          },
          {
            solution:
              "Review the affected implementation before selecting changes",
            benefit: "Can identify candidates for further investigation.",
            limitation:
              "Static review alone cannot establish runtime performance.",
            complexity: "moderate",
          },
        ],
        "The verified work requests a performance improvement without proving its cause.",
        "Representative reproduction conditions and authorized diagnostic access can be provided.",
        "Which workflow and conditions should be measured, and what outcome would be acceptable?",
      );
    }
  }
  return advice;
}

// These decisions track advice only. Formal requirement confirmation and scope
// approval continue through the existing server-managed workflows.
export function chooseRecommendation(
  advice: Advice,
  id: string,
  status: "selected" | "rejected",
): Advice {
  return {
    ...advice,
    recommendations: advice.recommendations.map((r) =>
      r.id === id ? { ...r, status } : r,
    ),
  };
}
export function resolveAssumption(
  advice: Advice,
  id: string,
  status: "confirmed" | "rejected",
): Advice {
  return {
    ...advice,
    assumptions: advice.assumptions.map((a) =>
      a.id === id ? { ...a, status } : a,
    ),
  };
}
