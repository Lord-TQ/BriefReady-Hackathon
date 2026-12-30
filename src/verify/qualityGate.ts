import type { Claim } from "../types";
import {
  anchored,
  approximate,
  negative,
  protects,
  reported,
  tentative,
} from "../extract";
import { nativeNegative, nativeTentative } from "../understand/multilingual";

export type GateStatus =
  "passed" | "needs_clarification" | "failed" | "human_review";

export type ClaimVerification = {
  claimId: string;
  status: GateStatus;
  reasons: string[];
};

export type VerificationSummary = {
  byClaim: Record<string, ClaimVerification>;
  passed: number;
  needsClarification: number;
  failed: number;
  humanReview: number;
  warnings: string[];
};

const isWorkClaim = (c: Claim) =>
  c.category === "Deliverable" || c.category === "Feature";

const currencyRe =
  /[₹$€£]|\b(?:INR|USD|EUR|GBP|Rs\.?|rupees|dollars|euros)\b/gi;
const numberTokenRe = /\d[\d,]*(?:\.\d+)?/g;
const stripCommas = (s: string) => s.replace(/,/g, "");

function normalizeCurrency(token: string): string {
  const lower = token.toLowerCase().replace(/\.$/, "");
  if (lower === "₹" || lower === "rs" || lower === "inr" || lower === "rupees")
    return "INR";
  if (lower === "$" || lower === "usd" || lower === "dollars") return "USD";
  if (lower === "€" || lower === "eur" || lower === "euros") return "EUR";
  if (lower === "£" || lower === "gbp") return "GBP";
  return lower.toUpperCase();
}

function extractCurrencies(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(currencyRe)) {
    out.add(normalizeCurrency(m[0]));
  }
  return out;
}

/**
 * Identify whether a span comes from an appended "Client answer · ..." block
 * written by `applyAnswers()`, using Unicode code-point offsets.
 */
function isClientAnswerSpan(
  sourcePoints: readonly string[],
  start: number,
): boolean {
  const lookbackStart = Math.max(0, start - 650);
  const before = sourcePoints.slice(lookbackStart, start).join("");
  const idx = before.lastIndexOf("\n\nClient answer · ");
  if (idx === -1) return false;
  const tail = before.slice(idx);
  return /^[\s\S]*?\n[^\n]*$/u.test(tail) && !tail.includes("\n\n", 2);
}

function currentDecisionQuotes(source: string, claim: Claim): string {
  if (claim.status !== "Confirmed" || claim.evidence.length <= 1) {
    return claim.evidence.map((s) => s.quote).join(" ");
  }
  const points = Array.from(source);
  const answerSpans = claim.evidence.filter((s) =>
    isClientAnswerSpan(points, s.start),
  );
  // If accepted client answers exist, superseded historical quotes must not block
  // the settled decision; all spans are still validated for exact anchoring above.
  const active = answerSpans.length > 0 ? answerSpans : claim.evidence;
  return active.map((s) => s.quote).join(" ");
}

/**
 * Deterministic per-claim verification gate.
 * Never mutates claims, never fabricates evidence, and never adds scope on its own.
 * Passing means evidence-grounded — NOT client-approved (checked separately in readiness.ts).
 */
export function verifyClaim(
  source: string,
  claim: Claim,
  warnings: string[] = [],
): ClaimVerification {
  const reasons: string[] = [];

  // 1. Missing decisions must never carry fabricated quotes.
  if (claim.status === "Missing") {
    if (claim.evidence.length > 0) {
      return {
        claimId: claim.id,
        status: "failed",
        reasons: [
          "Missing decision must not include fabricated quote evidence.",
        ],
      };
    }
    return {
      claimId: claim.id,
      status: "needs_clarification",
      reasons: [claim.reason || "Missing decision requires client input."],
    };
  }

  // 2. Confirmed and Unclear claims require anchored verbatim Unicode code-point spans.
  if (!claim.evidence.length) {
    return {
      claimId: claim.id,
      status: "failed",
      reasons: [`${claim.status} claim has no source evidence span.`],
    };
  }

  const badSpan = claim.evidence.find((s) => !anchored(source, s));
  if (badSpan) {
    return {
      claimId: claim.id,
      status: "failed",
      reasons: [
        `Evidence span "${badSpan.quote.slice(0, 60)}" does not match exact source code points [${badSpan.start}, ${badSpan.end}).`,
      ],
    };
  }

  // 3. Polarity safety: excluded work must never be confirmed as a task.
  // Use active settling quotes so accepted answers supersede old tentative/negative text.
  const combinedQuotes = currentDecisionQuotes(source, claim);
  if (isWorkClaim(claim) && claim.status === "Confirmed") {
    const valueNeg =
      (negative.test(claim.value) || nativeNegative.test(claim.value)) &&
      !protects.test(claim.value);
    const quoteNeg =
      (negative.test(combinedQuotes) || nativeNegative.test(combinedQuotes)) &&
      !protects.test(combinedQuotes) &&
      !/\b(?:no\s+longer|used\s+to\s+exclude|instead\s+of\s+no)\b/i.test(
        combinedQuotes,
      );
    if (valueNeg || quoteNeg) {
      return {
        claimId: claim.id,
        status: "failed",
        reasons: [
          "Negative or exclusion wording appears in a confirmed deliverable/feature.",
        ],
      };
    }
  }

  // 4. Budget currency identity and number consistency check.
  if (claim.category === "Budget" && claim.status === "Confirmed") {
    const quoteCurrencies = extractCurrencies(combinedQuotes);
    const valueCurrencies = extractCurrencies(claim.value);
    if (quoteCurrencies.size > 0 && valueCurrencies.size === 0) {
      return {
        claimId: claim.id,
        status: "human_review",
        reasons: [
          "Budget quote includes a currency unit/symbol missing from the extracted value.",
        ],
      };
    }
    if (
      quoteCurrencies.size > 0 &&
      valueCurrencies.size > 0 &&
      [...valueCurrencies].some((cur) => !quoteCurrencies.has(cur))
    ) {
      return {
        claimId: claim.id,
        status: "failed",
        reasons: [
          `Budget currency (${[...valueCurrencies].join(", ")}) does not match supporting quote (${[...quoteCurrencies].join(", ")}).`,
        ],
      };
    }
    const quoteNums = new Set(
      (combinedQuotes.match(numberTokenRe) ?? []).map(stripCommas),
    );
    const valueNums = (claim.value.match(numberTokenRe) ?? []).map(stripCommas);
    if (
      valueNums.length > 0 &&
      quoteNums.size > 0 &&
      valueNums.some((n) => !quoteNums.has(n))
    ) {
      return {
        claimId: claim.id,
        status: "failed",
        reasons: [
          "Budget number does not match the numeric figure in its supporting quote.",
        ],
      };
    }
  }

  // 5. Unresolved conflicts or Unclear status stay open for clarification.
  if (claim.status === "Unclear") {
    return {
      claimId: claim.id,
      status: "needs_clarification",
      reasons: [claim.reason || "Source passage is ambiguous or unresolved."],
    };
  }

  // 6. Tentative, reported, or approximate cues on a Confirmed claim must not silently pass.
  if (
    claim.category !== "Exclusion" &&
    (approximate.test(combinedQuotes) ||
      reported.test(combinedQuotes.trim()) ||
      tentative.test(combinedQuotes) ||
      nativeTentative.test(combinedQuotes))
  ) {
    return {
      claimId: claim.id,
      status: "needs_clarification",
      reasons: [
        "Confirmed claim quote contains tentative, approximate, or second-hand wording.",
      ],
    };
  }

  // 7. Surface coverage/omission warnings for reviewer visibility without rejecting valid scope.
  const hasOmissionWarning = warnings.some((w) =>
    /omitted|missed|incomplete coverage|partial/i.test(w),
  );
  if (hasOmissionWarning) {
    reasons.push("Evidence passed; check global omission/coverage warnings.");
    return {
      claimId: claim.id,
      status: "human_review",
      reasons,
    };
  }

  return {
    claimId: claim.id,
    status: "passed",
    reasons: [
      "Exact source quote verified with consistent polarity and units.",
    ],
  };
}

export function verifyClaims(
  source: string,
  claims: Claim[],
  warnings: string[] = [],
): VerificationSummary {
  const byClaim: Record<string, ClaimVerification> = {};
  let passed = 0;
  let needsClarification = 0;
  let failed = 0;
  let humanReview = 0;

  for (const claim of claims) {
    const v = verifyClaim(source, claim, warnings);
    byClaim[claim.id] = v;
    if (v.status === "passed") passed++;
    else if (v.status === "needs_clarification") needsClarification++;
    else if (v.status === "failed") failed++;
    else humanReview++;
  }

  return {
    byClaim,
    passed,
    needsClarification,
    failed,
    humanReview,
    warnings: [...warnings],
  };
}
