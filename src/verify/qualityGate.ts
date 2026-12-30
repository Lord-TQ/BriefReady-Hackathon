import type { Claim } from "../types";
import { approximate, protects, reported, tentative } from "../extract";
import { nativeTentative } from "../understand/multilingual";
import { isClientSpeaker, speakerPrefix } from "../understand/speakers";
import { overview, refuses, tidy, unsupported } from "./support";

export type GateStatus =
  "passed" | "needs_clarification" | "failed" | "human_review";

export type ClaimVerification = {
  claimId: string;
  status: GateStatus;
  reasons: string[];
  // The finding itself passed. Something else in the request may be missing.
  coverage?: true;
};
export type VerifyOptions = {
  // A separate Gemini review accepted these findings. It can vouch for a
  // translation, never for a wrong number, date or name.
  reviewed?: boolean;
  // Other agreed words a revised finding builds on.
  context?: (claim: Claim) => string | undefined;
};
export const byGemini = (mode: string) => mode.startsWith("Gemini");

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

// One request, prepared once for all of its findings.
type Request = {
  points: readonly string[];
  // Where the line around each point starts.
  lines: Uint32Array;
  facts: ReturnType<typeof overview>;
};
function prepare(source: string): Request {
  const points = Array.from(source);
  const lines = new Uint32Array(points.length + 1);
  for (let i = 1; i <= points.length; i++)
    lines[i] = points[i - 1] === "\n" ? i : lines[i - 1];
  return { points, lines, facts: overview(source) };
}
const marker = "\n\nClient answer · ";
// The question a quote answers, when `applyAnswers()` added it to the source.
function answered(points: readonly string[], start: number) {
  if (start < marker.length) return;
  const from = Math.max(0, start - 6000);
  const before = points.slice(from, start).join("");
  const at = before.lastIndexOf(marker);
  if (at < 0) return;
  const [question, ...rest] = before.slice(at + marker.length).split("\n");
  // A blank line ends the answer.
  if (!rest.length || rest.slice(0, -1).includes("")) return;
  return { question, at: from + Array.from(before.slice(0, at)).length };
}
// The words that settle a finding now. The client's latest answer replaces what
// it answers. A correction comes first in the evidence, after older quotes.
function currentWords(points: readonly string[], claim: Claim) {
  const all = { spans: claim.evidence, question: undefined, context: "" };
  if (claim.status !== "Confirmed") return all;
  const answers = claim.evidence.map((s) => answered(points, s.start));
  const last = answers.reduce(
    (a, b) => (b && (!a || b.at > a.at) ? b : a),
    undefined,
  );
  if (!last)
    return {
      ...all,
      spans: all.spans.filter((s) => s.start >= all.spans[0].start),
    };
  const current = (_: unknown, i: number) => answers[i]?.at === last.at;
  const spans = all.spans.filter(current);
  // "Yes" points back to earlier words. A new date or amount replaces them.
  const replaces =
    ["Budget", "Timeline"].includes(claim.category) &&
    spans.some((s) => /\p{Nd}/u.test(s.quote));
  return {
    spans,
    question: last.question,
    context: replaces
      ? ""
      : all.spans
          .filter((s) => !spans.includes(s))
          .map((s) => s.quote)
          .join("\n"),
  };
}
// The clause around a quote, with a currency sign that the quote cut off.
function clause(points: readonly string[], start: number, end: number) {
  const stop = (c?: string) => c === undefined || /[.!?;\n।॥]/.test(c);
  const from = start - 500,
    to = end + 500;
  while (start && start > from && !stop(points[start - 1])) start--;
  while (end < to && !stop(points[end])) end++;
  return points.slice(start, end).join("");
}
function whole(points: readonly string[], start: number, end: number) {
  const before = points.slice(Math.max(0, start - 5), start).join("");
  const after = points.slice(end, end + 9).join("");
  return (
    (before.match(/(?:[₹$€£¥]|\b(?:INR|USD|EUR|GBP|Rs\.?))\s?$/i)?.[0] ?? "") +
    points.slice(start, end).join("") +
    (after.match(/^\s?(?:rupees|dollars|euros|INR|USD|EUR|GBP)\b/i)?.[0] ?? "")
  );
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
  options: VerifyOptions = {},
): ClaimVerification {
  return check(prepare(source), claim, warnings, options);
}
function check(
  request: Request,
  claim: Claim,
  warnings: string[],
  options: VerifyOptions,
): ClaimVerification {
  // A finding that was reopened because it failed keeps failing until it is
  // answered or corrected.
  if (claim.withheld && claim.status === "Unclear") {
    const again = check(
      request,
      { ...claim, status: "Confirmed", withheld: undefined },
      [],
      options,
    );
    if (again.status !== "passed") return again;
  }
  const { points } = request;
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

  const badSpan = claim.evidence.find(
    (s) =>
      s.start < 0 ||
      !s.quote.trim() ||
      points.slice(s.start, s.end).join("") !== s.quote,
  );
  if (badSpan) {
    return {
      claimId: claim.id,
      status: "failed",
      reasons: [
        `Evidence span "${badSpan.quote.slice(0, 60)}" does not match exact source code points [${badSpan.start}, ${badSpan.end}).`,
      ],
    };
  }

  const { spans, question, context } = currentWords(points, claim);
  const combinedQuotes = tidy(spans.map((s) => s.quote).join(" "));
  const value = tidy(claim.value);
  const confirmed = claim.status === "Confirmed";
  const outcome = (status: GateStatus, reason: string) => ({
    claimId: claim.id,
    status,
    reasons: [reason],
  });

  // 3. Polarity: excluded work must never be confirmed as a task, and no
  // finding may turn the client's "no" into a "yes".
  if (confirmed && claim.category !== "Exclusion") {
    const valueNeg = refuses(value) && !protects.test(value);
    const quoteNeg =
      refuses(combinedQuotes) &&
      !protects.test(combinedQuotes) &&
      !/\b(?:no\s+longer|used\s+to\s+exclude|instead\s+of\s+no)\b/i.test(
        combinedQuotes,
      );
    if (isWorkClaim(claim) && (valueNeg || quoteNeg))
      return outcome(
        "failed",
        "Negative or exclusion wording appears in a confirmed deliverable/feature.",
      );
    if (quoteNeg && !valueNeg)
      return claim.category === "Scope"
        ? outcome("failed", "The quote rules out what this finding confirms.")
        : outcome(
            "human_review",
            "The quote says no to something. The finding does not.",
          );
  }

  // 4. The facts and the subject must match the client's words.
  if (confirmed) {
    const problem = unsupported(claim, {
      said: spans.map((s) => whole(points, s.start, s.end)).join("\n"),
      question,
      context: context + "\n" + (options.context?.(claim) ?? ""),
      request: request.facts,
      around: spans.map((s) => clause(points, s.start, s.end)).join("\n"),
      reviewed: !!options.reviewed,
    });
    if (problem) return outcome(problem.status, problem.reason);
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

  // A designer or colleague cannot approve work for the client.
  if (claim.category !== "Context") {
    const speaker = spans
      .map(({ start }) => {
        const line = request.lines[start];
        return points
          .slice(line, line + 40)
          .join("")
          .match(speakerPrefix)?.[1];
      })
      .find((name) => name && !isClientSpeaker(name) && !/^you$/i.test(name));
    if (speaker)
      return outcome(
        "needs_clarification",
        `The quote comes from “${speaker}”. The client has not agreed to it.`,
      );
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
      coverage: true,
    };
  }

  return {
    claimId: claim.id,
    status: "passed",
    reasons: [
      "The quote is exact, and its facts and subject match this finding.",
    ],
  };
}

// Checks findings of one request one at a time.
export function verifier(source: string, options: VerifyOptions = {}) {
  const request = prepare(source);
  return (claim: Claim) => check(request, claim, [], options);
}
export function verifyClaims(
  source: string,
  claims: Claim[],
  warnings: string[] = [],
  options: VerifyOptions = {},
): VerificationSummary {
  const request = prepare(source);
  const byClaim: Record<string, ClaimVerification> = {};
  let passed = 0;
  let needsClarification = 0;
  let failed = 0;
  let humanReview = 0;

  for (const claim of claims) {
    const v = check(request, claim, warnings, options);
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
