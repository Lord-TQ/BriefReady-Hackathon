import type { Claim } from "../types";
import { releases } from "../facts";
import { decision, decisionsOf } from "../ontology";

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
      /\b(?:prototype|(?:first|initial) draft|beta|phase (?:\d+|one|two|three)|milestone \d+|start date)\b/,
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

const clearSalesAnswer = (answer?: string) => {
  if (
    !answer ||
    isUnsureAnswer(answer) ||
    /\b(?:if|unless|might|perhaps|not yet)\b/i.test(answer)
  )
    return;
  if (browseOnlyPattern.test(answer)) return "browse";
  if (
    buyOnlinePattern.test(answer) &&
    !/\b(?:not|no|never|don['’]?t)\b/i.test(answer)
  )
    return "buy";
};

// Decisions in explicitly different releases must be settled independently.
const sameRelease = (a: Claim, b?: Claim) => {
  if (!b) return true;
  const left = releases(a.value + "\n" + questionText(a));
  const right = releases(b.value + "\n" + questionText(b));
  return !left.length || !right.length || left.some((r) => right.includes(r));
};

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
  !c.withheld &&
  (/\b(?:payments?|checkout|purchase|online sales|sell online|buy online|e-?commerce|online store|browse only|only browse|showcase only)\b/i.test(
    c.value,
  ) ||
    browseOnlyPattern.test(c.value));

const isGoogleLoginExclusion = (c: Claim) =>
  c.category === "Exclusion" &&
  c.status === "Confirmed" &&
  !c.withheld &&
  /\b(?:google login|google sign[- ]?in|oauth)\b/i.test(c.value);

const isBuyOnlineConfirmed = (
  claims: Claim[],
  answers?: Record<string, string>,
  question?: Claim,
) =>
  claims.some(
    (c) =>
      c.status === "Confirmed" &&
      !c.withheld &&
      ["Feature", "Deliverable", "Scope"].includes(c.category) &&
      sameRelease(c, question) &&
      (/\b(?:payments?|checkout|online store|e-?commerce|buy online|sell online|online sales|purchase online)\b/i.test(
        c.value,
      ) ||
        (isOnlineSalesClaim(c) && buyOnlinePattern.test(c.value))),
  ) ||
  claims.some((c) => {
    if (!isOnlineSalesClaim(c) || !sameRelease(c, question)) return false;
    const ans = answers?.[c.id];
    return clearSalesAnswer(ans) === "buy";
  });

const paymentWork =
  /\b(?:payments?|checkout|online store|e-?commerce|buy online|sell online|online sales|purchase online)\b/i;
const googleWork = /\b(?:google login|google sign[- ]?in|oauth)\b/i;
// "No checkout in phase one" says nothing about phase two. A question is only
// pointless when every release it is about has been ruled out.
function ruledOut(
  claims: Claim[],
  exclusions: Claim[],
  kind: RegExp,
  question?: Claim,
) {
  const covers = (named: string[]) =>
    exclusions.find((e) => {
      const out = releases(e.value);
      return (
        !out.length || (named.length > 0 && named.every((r) => out.includes(r)))
      );
    });
  const own = question
    ? releases(question.value + "\n" + questionText(question))
    : [];
  if (own.length) return covers(own);
  const wanted = claims.filter(
    (c) =>
      ["Deliverable", "Feature"].includes(c.category) &&
      c.status === "Confirmed" &&
      !c.withheld &&
      kind.test(c.value),
  );
  return wanted.every((c) => covers(releases(c.value)))
    ? exclusions[0]
    : undefined;
}
export function isBrowseOnlyOrPaymentsExcluded(
  claims: Claim[],
  answers?: Record<string, string>,
  question?: Claim,
): { excluded: boolean; by?: string } {
  const excl = ruledOut(
    claims,
    claims.filter(isPaymentExclusion),
    paymentWork,
    question,
  );
  if (excl) return { excluded: true, by: excl.id };

  for (const c of claims) {
    if (!isOnlineSalesClaim(c) || !sameRelease(c, question)) continue;
    const ans = answers?.[c.id];
    if (clearSalesAnswer(ans) === "browse") {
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

// Words that every question of its kind uses.
const common =
  /^(?:what|which|who|how|much|many|is|are|was|has|have|been|be|the|a|an|your|our|my|you|we|i|it|this|that|do|does|should|would|could|can|must|will|for|of|in|on|to|by|and|or|any|there|please|confirm(?:ed)?|clarify|describe|budget|range|approved|total|overall|exact|final|maximum|limit|amount|price|cost|spend|use|used|set|need|want|like|references?|criteria|style|experience|measurable|performance|target|meet)$/;
const specifics = (c: Claim) => {
  const text = questionText(c).toLowerCase();
  // A question that quotes the client is about those words.
  const about = text.match(/“([^”]+)”/)?.[1] ?? text;
  return (about.match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !common.test(w));
};
const purpose = (c: Claim) => {
  const when = releases(c.value + "\n" + questionText(c)).join();
  if (c.conflict) return "conflict:" + c.conflict;
  if (c.decision) return `decision:${c.decision}@${when}`;
  if (c.category === "Timeline")
    return `Timeline:${detectMilestone(c)}@${when}`;
  if (["Design", "Budget", "Performance"].includes(c.category))
    return `${c.category}@${when}`;
  return norm(questionText(c) || c.value);
};
// Two questions in one category are the same question only when neither adds
// something of its own. The design budget is not the development budget.
function repeats(a: Claim, b: Claim) {
  if (purpose(a) !== purpose(b)) return false;
  if (a.conflict || !["Design", "Budget", "Performance"].includes(a.category))
    return true;
  const [x, y] = [specifics(a), specifics(b)];
  return x.every((w) => y.includes(w)) || y.every((w) => x.includes(w));
}

export const basePriority = (c: Claim) =>
  (c.affects?.length ?? 2) * 10 +
  (c.status === "Unclear" ? 6 : 0) +
  (/conflict|excluded/i.test(c.reason) ? 50 : 0) +
  (/asap|urgent/i.test(c.value) ? 10 : 0);
// Store one priority on every open finding, so each screen and export sorts
// them alike. The base stays apart, so ranking again never adds a boost twice.
export function rank(claims: Claim[], boosts: Map<string, DependencyBoost>) {
  for (const c of claims) {
    if (c.status === "Confirmed") continue;
    c.basePriority ??= basePriority(c);
    c.priority = c.basePriority + (boosts.get(c.id)?.score ?? 0);
    c.priorityReason = buildPriorityReason(c, boosts.get(c.id));
  }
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

  const googleExclusions = claims.filter(isGoogleLoginExclusion);

  const eligible: Array<Claim & { priorityReason: string }> = [];

  for (const claim of claims) {
    if (claim.status === "Confirmed") continue;
    const q = questionText(claim);

    if (
      claim.status === "Missing" &&
      isOnlineSalesClaim(claim) &&
      !claim.conflict &&
      !claim.withheld &&
      clearSalesAnswer(answers?.[claim.id])
    ) {
      continue;
    }

    if (isPaymentProviderClaim(claim)) {
      const { excluded, by } = isBrowseOnlyOrPaymentsExcluded(
        claims,
        answers,
        claim,
      );
      if (excluded) {
        suppressed.push({
          id: claim.id,
          question: q,
          by,
          reason: "Online payments are excluded or set to browse only.",
        });
        continue;
      }
    }
    const waits =
      isPaymentProviderClaim(claim) ||
      decisionsOf(claim).some((id) =>
        decision(id)?.after?.includes("site.sales"),
      );
    const openOnlineSales = claims.find(
      (c) =>
        c.status !== "Confirmed" &&
        isOnlineSalesClaim(c) &&
        sameRelease(c, claim) &&
        !isBrowseOnlyOrPaymentsExcluded(claims, answers, c).excluded &&
        !isBuyOnlineConfirmed(claims, answers, c),
    );
    if (waits && openOnlineSales) {
      deferred.push({
        id: claim.id,
        question: q,
        waitingFor: openOnlineSales.id,
        reason: "Decide whether visitors buy online or only browse first.",
      });
      continue;
    }

    const googleExcluded =
      isAccountLinkingClaim(claim) &&
      ruledOut(claims, googleExclusions, googleWork, claim);
    if (googleExcluded) {
      suppressed.push({
        id: claim.id,
        question: q,
        by: googleExcluded.id,
        reason: "Google sign-in is excluded from scope.",
      });
      continue;
    }

    const boost = boosts?.get(claim.id);
    // Without boosts, use the priority that rank() stored.
    const priority = boosts
      ? (claim.basePriority ?? claim.priority ?? basePriority(claim)) +
        (boost?.score ?? 0)
      : (claim.priority ?? basePriority(claim));

    eligible.push({
      ...claim,
      priority,
      priorityReason:
        (!boosts && claim.priorityReason) || buildPriorityReason(claim, boost),
    });
  }

  const questions: typeof eligible = [];
  for (const c of eligible.sort((a, b) => b.priority! - a.priority!))
    if (questions.length < limit && !questions.some((q) => repeats(q, c)))
      questions.push(c);

  return { questions, suppressed, deferred };
}
