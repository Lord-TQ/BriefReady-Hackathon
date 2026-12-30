import type { Claim } from "../types";

export const NOT_SURE_YET = "Not sure yet";

export type SuppressedQuestion = {
  id: string;
  question: string;
  reason: string;
  by?: string;
};

export type DeferredQuestion = {
  id: string;
  question: string;
  waitingFor: string;
  reason: string;
};

export type DependencyBoost = {
  score: number;
  blockedTasks: string[];
  reason: string;
};

export type SelectQuestionsOptions = {
  limit?: number;
  answers?: Record<string, string>;
  dependencyBoosts?: Map<string, DependencyBoost>;
};

export type AdaptiveQuestionSelection = {
  questions: Array<Claim & { priorityReason: string }>;
  suppressed: SuppressedQuestion[];
  deferred: DeferredQuestion[];
};

const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}₹$€£]+/gu, " ")
    .trim();

const questionText = (c: Claim) => c.question ?? c.localizedQuestion ?? "";

export function detectMilestone(c: Claim): string {
  if (c.category !== "Timeline") return "";
  const text = `${c.value} ${questionText(c)}`.toLowerCase();
  return (
    text.match(
      /\b(?:prototype|(?:first|initial) draft|beta|phase \d+|milestone \d+|start date)\b/,
    )?.[0] ?? "delivery"
  );
}

const isUnsureAnswer = (value?: string) => {
  if (!value) return false;
  const trimmed = value.trim();
  return (
    !trimmed ||
    trimmed.toLowerCase() === NOT_SURE_YET.toLowerCase() ||
    /\b(?:not sure|don['’]?t know|undecided|tbd|maybe|later|pata nahi)\b/i.test(
      trimmed,
    )
  );
};

const browseOnlyPattern =
  /\b(?:browse only|only browse|showcase only|catalogue only|catalog only|no (?:online )?(?:payments?|checkout|sales|orders?)|without (?:online )?(?:payments?|checkout))\b|सिर्फ देख|फक्त पाह|sirf dekh/i;

const buyOnlinePattern =
  /\b(?:buy online|sell online|online sales|online shopping|purchase online|accept payments?|online checkout)\b/i;

export const isOnlineSalesClaim = (c: Claim) =>
  /^online sales\b/i.test(c.value) ||
  /buy online or only browse|sell online|online sales/i.test(questionText(c));

export const isPaymentProviderClaim = (c: Claim) =>
  /^payment provider\b/i.test(c.value) ||
  /which payment provider|payment gateway.*provider/i.test(questionText(c));

export const isAccountLinkingClaim = (c: Claim) =>
  /^account linking\b/i.test(c.value) ||
  /google sign-in.*existing accounts|account linking/i.test(questionText(c));

const isPaymentExclusion = (c: Claim) =>
  c.category === "Exclusion" &&
  c.status === "Confirmed" &&
  (/\b(?:payments?|checkout|purchase|online sales|sell online|buy online|e-?commerce|online store|browse only|only browse|showcase only)\b/i.test(
    c.value,
  ) ||
    browseOnlyPattern.test(c.value));

const isGoogleLoginExclusion = (c: Claim) =>
  c.category === "Exclusion" &&
  c.status === "Confirmed" &&
  /\b(?:google login|google sign[- ]?in|oauth)\b/i.test(c.value);

const isBuyOnlineConfirmed = (
  claims: Claim[],
  answers?: Record<string, string>,
) =>
  claims.some(
    (c) =>
      c.status === "Confirmed" &&
      c.category !== "Exclusion" &&
      (/\b(?:payments?|checkout|online store|e-?commerce|buy online|sell online|online sales|purchase online)\b/i.test(
        c.value,
      ) ||
        (isOnlineSalesClaim(c) && buyOnlinePattern.test(c.value))),
  ) ||
  claims.some((c) => {
    if (!isOnlineSalesClaim(c)) return false;
    const ans = answers?.[c.id];
    return !!ans && !isUnsureAnswer(ans) && buyOnlinePattern.test(ans);
  });

export function isBrowseOnlyOrPaymentsExcluded(
  claims: Claim[],
  answers?: Record<string, string>,
): { excluded: boolean; by?: string } {
  const excl = claims.find(isPaymentExclusion);
  if (excl) return { excluded: true, by: excl.id };

  for (const c of claims) {
    if (!isOnlineSalesClaim(c)) continue;
    const ans = answers?.[c.id];
    if (ans && !isUnsureAnswer(ans) && browseOnlyPattern.test(ans)) {
      return { excluded: true, by: c.id };
    }
  }
  return { excluded: false };
}

function buildPriorityReason(c: Claim, boost?: DependencyBoost): string {
  const parts: string[] = [];
  if (/conflict|excluded/i.test(c.reason)) {
    parts.push("Conflict or exclusion needs resolution");
  }
  if (boost && boost.blockedTasks.length > 0) {
    const count = boost.blockedTasks.length;
    parts.push(`Unblocks ${count} dependent ${count === 1 ? "task" : "tasks"}`);
  }
  if (/asap|urgent/i.test(c.value)) {
    parts.push("Urgent timeline wording");
  }
  if (c.affects?.length) {
    parts.push(`Affects ${c.affects.join(", ")}`);
  }
  if (!parts.length) {
    parts.push(
      c.status === "Unclear"
        ? "Needs clarification from source"
        : "Missing decision needed for brief",
    );
  }
  return parts.join(". ") + ".";
}

function dedupeKey(c: Claim): string {
  if (c.category === "Timeline") return `Timeline:${detectMilestone(c)}`;
  if (["Design", "Budget", "Performance"].includes(c.category)) {
    return c.category;
  }
  return norm(questionText(c) || c.value);
}

/**
 * Select and rank up to `limit` clarification questions (default 5) with:
 * - prerequisite ordering (online sales vs browse-only before payment provider)
 * - suppression of irrelevant follow-ups when excluded or browse-only
 * - milestone-safe deduplication (prototype vs final delivery stay separate)
 * - multilingual compatibility (`canonical` question preserved untouched)
 * - inspectable plain-language `priorityReason`
 */
export function selectQuestions(
  claims: Claim[],
  options: SelectQuestionsOptions = {},
): AdaptiveQuestionSelection {
  const limit = options.limit ?? 5;
  const answers = options.answers;
  const boosts = options.dependencyBoosts;

  const suppressed: SuppressedQuestion[] = [];
  const deferred: DeferredQuestion[] = [];

  const paymentExcluded = isBrowseOnlyOrPaymentsExcluded(claims, answers);
  const buyConfirmed = isBuyOnlineConfirmed(claims, answers);
  const googleExcluded = claims.find(isGoogleLoginExclusion);
  const openOnlineSales = claims.find(
    (c) =>
      c.status !== "Confirmed" &&
      isOnlineSalesClaim(c) &&
      !paymentExcluded.excluded &&
      !buyConfirmed,
  );

  const eligible: Array<Claim & { priorityReason: string }> = [];

  for (const claim of claims) {
    if (claim.status === "Confirmed") continue;
    const q = questionText(claim);

    if (isPaymentProviderClaim(claim)) {
      if (paymentExcluded.excluded) {
        suppressed.push({
          id: claim.id,
          question: q,
          by: paymentExcluded.by,
          reason: "Online payments are excluded or set to browse only.",
        });
        continue;
      }
      if (openOnlineSales) {
        deferred.push({
          id: claim.id,
          question: q,
          waitingFor: openOnlineSales.id,
          reason: "Decide whether visitors buy online or only browse first.",
        });
        continue;
      }
    }

    if (isAccountLinkingClaim(claim) && googleExcluded) {
      suppressed.push({
        id: claim.id,
        question: q,
        by: googleExcluded.id,
        reason: "Google sign-in is excluded from scope.",
      });
      continue;
    }

    const boost = boosts?.get(claim.id);
    const basePriority =
      claim.basePriority ??
      claim.priority ??
      (claim.affects?.length ?? 2) * 10 +
        (claim.status === "Unclear" ? 6 : 0) +
        (/conflict|excluded/i.test(claim.reason) ? 50 : 0) +
        (/asap|urgent/i.test(claim.value) ? 10 : 0);
    const priority = basePriority + (boost?.score ?? 0);

    eligible.push({
      ...claim,
      priority,
      priorityReason: buildPriorityReason(claim, boost),
    });
  }

  const seen = new Set<string>();
  const questions = eligible
    .sort((a, b) => (b.priority ?? 26) - (a.priority ?? 26))
    .filter((c) => {
      const key = dedupeKey(c);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);

  return { questions, suppressed, deferred };
}
