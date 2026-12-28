import type { Claim } from "./types";
import { tasks, sections, unresolved } from "./pipeline";
import { injection, negative, span, tentative } from "./extract";

export const baseline =
  "Build a fitness app for Android. Add workout tracking. No online payments in the first release. Budget ₹1,20,000. Launch by 28 February 2027.";
export const followup =
  "Add online payments in the first release. Add a trainer dashboard. Launch by 15 February 2027. Maybe add diet plans later.";

export type Choice = "propose" | "keep" | "ask";
// Only compare calendar dates with an explicit year and an unambiguous format.
function calendar(s: string) {
  const date = s.match(
    /\b(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})\b/i,
  );
  const iso = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (!date && !iso) return;
  const day = Number(date?.[1] || iso?.[3]),
    year = Number(date?.[3] || iso?.[1]);
  const month = date
    ? "jan feb mar apr may jun jul aug sep oct nov dec"
        .split(" ")
        .indexOf(date[2].toLowerCase().slice(0, 3))
    : Number(iso?.[2]) - 1;
  const d = new Date(Date.UTC(year, month, day));
  if (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month &&
    d.getUTCDate() === day
  )
    return d.getTime();
}
export function shift({ prior, next }: Change) {
  if (
    prior?.category !== "Timeline" ||
    next.category !== "Timeline" ||
    prior.status !== "Confirmed" ||
    next.status !== "Confirmed"
  )
    return;
  const a = calendar(prior.value),
    b = calendar(next.value);
  if (a === undefined || b === undefined || a === b) return;
  const days = Math.abs(b - a) / 86400000;
  return (
    days + " day" + (days === 1 ? "" : "s") + (b < a ? " earlier" : " later")
  );
}
export type Change = {
  next: Claim;
  prior?: Claim;
  kind:
    | "Reversal"
    | "New request"
    | "Changed"
    | "Design change"
    | "Provider change"
    | "Scope conflict"
    | "New context"
    | "Uncertain"
    | "Repeated"
    | "Clarification";
  allow: boolean;
  clarification?: string;
};

const loginPattern =
  /\b(google|outlook|microsoft|apple|github|facebook|linkedin|saml|email)\s+(?:log[- ]?in|sign[- ]?in|authentication|sso)\b/i;
const loginProvider = (c: Claim) => {
  const raw = (c.evidence
    .map((e) => e.quote)
    .join(" ")
    .match(loginPattern) ?? c.value.match(loginPattern))?.[1];
  return raw ? raw[0].toUpperCase() + raw.slice(1).toLowerCase() : undefined;
};
const surface =
  /\b(checkout|dashboard|cart|registration|login|search|profile|catalogue|homepage)\b/i;
function target(c: Claim) {
  return (c.value.match(surface) ??
    c.evidence[0]?.quote.match(surface))?.[1].toLowerCase();
}

// An adjective can have its own evidence span inside a larger repair request.
// Compare that request once, using the component rather than the adjective.
function taskFindings(original: string, source: string, incoming: Claim[]) {
  let out = incoming.filter((c) => {
    if (!/\b(?:website|site|web app)\b/i.test(original)) return true;
    const quote = c.evidence[0]?.quote.trim() || "";
    const existing =
      /^(?:my|our|the|existing)\s+(?:existing\s+)?(?:(?:js|javascript|react|vue|angular)\s+)?(?:website|webite|site|web app)$/i;
    return !(
      existing.test(quote) &&
      /^(?:(?:existing|js|javascript|react|my|our)\s+)*(?:website|webite|site|web app)$/i.test(
        c.value.trim(),
      )
    );
  });
  for (const m of source.matchAll(
    /\b(?:fix|repair|speed up|optimise|optimize)\s+(?:the\s+)?(?:slow(?:[- ]loading)?\s+)?(?:checkout|dashboard|cart|registration|login|search|profile|catalogue|homepage)\b/gi,
  )) {
    const ev = span(source, m.index!, m[0]);
    const group = out.filter(
      (c) =>
        ["Feature", "Performance", "Scope", "Deliverable"].includes(
          c.category,
        ) && c.evidence.some((e) => e.start >= ev.start && e.end <= ev.end),
    );
    if (!group.length) continue;
    const main = group.find((c) => c.category === "Feature") ?? group[0];
    out = out
      .filter((c) => !group.includes(c) || c === main)
      .map((c) => (c === main ? { ...c, value: m[0], evidence: [ev] } : c));
  }
  return out;
}

const styles =
  /\b(modern|vintage|retro|classic|minimalist|minimal|contemporary|rustic|playful|industrial|futuristic|traditional|elegant|luxurious|bold)\b/i;
function style(c: Claim) {
  if (c.category !== "Design") return;
  return (c.value.match(styles) ??
    c.evidence[0]?.quote.match(styles))?.[1].toLowerCase();
}

// A follow-up can describe the client's business without requesting a feature.
// Preserve such statements as quoted context even when the extractor omits them.
export function replayFindings(
  original: string,
  source: string,
  incoming: Claim[],
) {
  let findings = taskFindings(
    original,
    source,
    incoming.filter((c) => c.status !== "Missing"),
  );
  for (const part of source.matchAll(/[^.!?;\n]+/g)) {
    const s = part[0];
    if (injection.test(s) || negative.test(s)) continue;
    const visual = s.match(
      new RegExp(
        styles.source +
          String.raw`\s+(?:look|style|design|aesthetic|theme|feel|vibe)\b`,
        "i",
      ),
    );
    const sale =
      s.match(
        /\b(?:the\s+)?([\p{L}][\p{L}-]*)\s+(?:i['’]?m|i am|we['’]?re|we are)\s+selling\b/iu,
      ) ??
      s.match(
        /\b(?:we sell|i sell|i['’]?m selling|i am selling|we['’]?re selling|we are selling)\s+([\p{L}][\p{L}-]*)\b/iu,
      );
    const evidence = (m: RegExpMatchArray) =>
      span(source, part.index! + m.index!, m[0]);
    if (visual) {
      const term = visual[0].match(styles)![1].toLowerCase();
      const design = findings.find((c) => style(c) === term);
      const generic = findings.find(
        (c) =>
          ["Scope", "Deliverable", "Feature", "Design"].includes(c.category) &&
          c.evidence.some((e) => e.quote.includes(visual[0])) &&
          c.value.toLowerCase().includes(term),
      );
      if (
        !design &&
        generic &&
        !/\b(?:build|add|implement|include|deploy)\b/i.test(generic.value)
      ) {
        findings = findings.map((c) =>
          c === generic
            ? {
                ...c,
                status: "Unclear",
                category: "Design",
                value: visual[0],
                reason: "The visual direction needs confirmation.",
                evidence: [evidence(visual)],
              }
            : c,
        );
      } else if (!design) {
        findings.push({
          id: "D" + part.index,
          category: "Design",
          value: visual[0],
          status: "Unclear",
          reason: "The visual direction needs confirmation.",
          evidence: [evidence(visual)],
        });
      }
    }
    if (
      !sale ||
      tentative.test(s) ||
      /\b(?:not|never|stopped|may|might|wish|pretend)\b/i.test(s) ||
      /^(?:a|the|my|our|some|this|that|it|them|to|online|what|products?|things?|items?)$/i.test(
        sale[1],
      )
    )
      continue;
    const product = sale[1].toLowerCase();
    const mentioned = (str: string) =>
      str
        .toLowerCase()
        .split(/[^\p{L}-]+/u)
        .includes(product);
    findings = findings.filter(
      (c) =>
        !(
          (c.category === "Context" ||
            (c.category === "Scope" &&
              c.status === "Unclear" &&
              c.value.includes(sale[0]))) &&
          mentioned(c.value) &&
          c.evidence.some((e) => s.includes(e.quote))
        ),
    );
    if (mentioned(original)) continue;
    findings.push({
      id: "P" + part.index,
      category: "Context",
      value: "Selling " + product,
      status: "Unclear",
      reason:
        "The client sells " +
        product +
        ". How that affects the project is still open.",
      question:
        /\b(?:website|site|store|shop)\b/i.test(original) &&
        !/\b(?:checkout|e-commerce|online sales|online purchases|payments?)\b/i.test(
          original,
        )
          ? "Should the website showcase " +
            product +
            " only, or should customers also be able to buy them online?"
          : "How should " + product + " be represented in this project?",
      evidence: [evidence(sale)],
    });
  }
  return findings;
}

function terms(s: string) {
  const parts =
    s
      .toLowerCase()
      .replace(/\b(payments?|pay online)\b/g, "payment")
      .replace(/\b(sign in|log in)\b/g, "login")
      .match(/[\p{L}\p{N}]+/gu) || [];
  return new Set(
    parts.filter(
      (t) =>
        t.length > 2 &&
        !/^(the|and|for|are|our|your|with|from|will|provide|add|need|would|please|including|include|should|maybe|first|release|now|not|without|must|have|use|can|only|online|build|create|implement|integrate|application|separate|later|new|confirmed|client|developer|want|don|remove|that|scope|into|this|instead|also|enable)$/.test(
          t,
        ),
    ),
  );
}
function similarity(a: Claim, b: Claim) {
  const left = terms(a.value),
    right = terms(b.value);
  const overlap = [...left].filter((t) => right.has(t)).length;
  if (!overlap) return 0;
  return (2 * overlap) / (left.size + right.size);
}
function release(c: Claim) {
  const tag = c.value
    .toLowerCase()
    .match(
      /\b(first|second|third|initial) (?:release|phase|version)\b|\b(?:phase|version|release|v)\s*(\d+)\b/,
    );
  return (
    tag?.[2] ||
    (
      { first: "1", initial: "1", second: "2", third: "3" } as Record<
        string,
        string
      >
    )[tag?.[1] || ""]
  );
}
function match(next: Claim, base: Claim[]) {
  const pool = base.filter(
    (b) =>
      b.status !== "Missing" &&
      (!release(b) || !release(next) || release(b) === release(next)),
  );
  if (style(next)) {
    const candidates = pool.filter((c) => style(c));
    return (
      candidates.find((c) => style(c) === style(next)) ??
      (candidates.length === 1 ? candidates[0] : undefined)
    );
  }
  const component = target(next);
  if (
    component &&
    ["Feature", "Deliverable", "Performance", "Scope"].includes(next.category)
  ) {
    const exclusion = pool.find(
      (c) =>
        c.category === "Exclusion" &&
        c.status === "Confirmed" &&
        target(c) === component,
    );
    if (exclusion) return exclusion;
  }
  if (loginProvider(next)) {
    const providers = pool.filter(
      (c) => c.category === "Feature" && loginProvider(c),
    );
    if (
      /\b(?:also|alongside|as well|in addition|too)\b/i.test(
        next.evidence[0].quote,
      )
    )
      return;
    return (
      providers.find((c) => loginProvider(c) === loginProvider(next)) ??
      (providers.length === 1 ? providers[0] : undefined)
    );
  }
  if (next.category === "Budget" || next.category === "Timeline") {
    const key = (c: Claim) =>
      c.value
        .toLowerCase()
        .match(/\b(?:prototype|draft|beta|phase \d+|deposit|advance)\b/)?.[0] ||
      "main";
    const same = pool.filter(
      (c) => c.category === next.category && key(c) === key(next),
    );
    return same.length === 1 ? same[0] : undefined;
  }
  const work = ["Deliverable", "Feature", "Exclusion", "Scope"];
  const scored = pool
    .filter((c) => !component || !target(c) || target(c) === component)
    .filter(
      (c) =>
        c.category === next.category ||
        (work.includes(c.category) && work.includes(next.category)),
    )
    .map((c) => ({ c, score: similarity(c, next) }))
    .sort((a, b) => b.score - a.score);
  return scored[0]?.score >= 0.45 && scored[0].score > (scored[1]?.score || 0)
    ? scored[0].c
    : undefined;
}
export function compare(
  base: Claim[],
  incoming: Claim[],
  links: Record<string, string> = {},
): Change[] {
  return incoming
    .filter((c) => c.status !== "Missing")
    .map((next) => {
      const prior =
        next.id in links
          ? base.find((c) => c.id === links[next.id])
          : match(next, base);
      const text = next.evidence.map((e) => e.quote).join(" ");
      if (
        prior?.category === "Exclusion" &&
        next.category !== "Exclusion" &&
        /\b(?:fix|repair|speed up|optimise|optimize)\b/i.test(text) &&
        target(next) &&
        target(next) === target(prior)
      ) {
        const item = target(next)!;
        const clarification =
          "The original scope excluded " +
          item +
          ". Should we now include the " +
          item +
          " fix, and what performance target should it meet?";
        return {
          prior,
          next: { ...next, reason: clarification },
          kind: "Scope conflict",
          allow: false,
          clarification,
        };
      }
      const oldLogin = prior && loginProvider(prior),
        newLogin = loginProvider(next);
      if (
        oldLogin &&
        newLogin &&
        oldLogin !== newLogin &&
        next.category !== "Exclusion" &&
        prior?.category === "Feature" &&
        !/\b(?:instead|replace|switch from)\b/i.test(text)
      ) {
        const clarification =
          "Should " +
          newLogin +
          " login replace " +
          oldLogin +
          " login, or work alongside it?";
        return {
          prior,
          next: { ...next, value: newLogin + " login", reason: clarification },
          kind: "Provider change",
          allow: false,
          clarification,
        };
      }
      const uncertain =
        next.status !== "Confirmed" ||
        tentative.test(text) ||
        /\b(undecided|not confirmed|not decided|haven['’]t decided|consider|potentially|possibly|perhaps)\b/i.test(
          text,
        );
      const blocked =
        next.category === "Context" ||
        (negative.test(text) && next.category !== "Exclusion");
      const designChange =
        prior && style(prior) && style(next) && style(prior) !== style(next);
      const kind = designChange
        ? "Design change"
        : next.category === "Context" && !prior
          ? "New context"
          : uncertain
            ? "Uncertain"
            : !prior
              ? "New request"
              : prior.status !== "Confirmed"
                ? "Clarification"
                : (prior.category === "Exclusion") !==
                    (next.category === "Exclusion")
                  ? "Reversal"
                  : prior.value.toLowerCase() === next.value.toLowerCase()
                    ? "Repeated"
                    : "Changed";
      return {
        prior,
        next,
        kind,
        allow: !designChange && !uncertain && !blocked && kind !== "Repeated",
      };
    });
}

export function preview(
  base: Claim[],
  changes: Change[],
  choices: Record<string, Choice>,
) {
  const proposed = changes.filter(
    (c) => c.allow && choices[c.next.id] === "propose",
  );
  const replaced = new Set(proposed.map((c) => c.prior?.id));
  const keep = changes.filter(
    (c) => choices[c.next.id] === "keep" && c.kind !== "Repeated",
  );
  const ask = changes.filter((c) => choices[c.next.id] === "ask");
  const pending = changes.filter(
    (c) => c.kind !== "Repeated" && !choices[c.next.id],
  );
  const added = proposed.map((c) => ({ ...c.next, id: "F" + c.next.id }));
  const claims = base
    .filter(
      (c) =>
        !replaced.has(c.id) &&
        !(
          c.status === "Missing" &&
          ["Budget", "Timeline"].includes(c.category) &&
          added.some((d) => d.category === c.category)
        ),
    )
    .concat(added);
  const before = tasks(base),
    after = tasks(claims);
  const removed = before.filter((c) => replaced.has(c.id));
  const questions = ask.map(({ prior, next, kind, clarification }) =>
    clarification
      ? clarification
      : kind === "Design change" && prior
        ? "Should the " +
          style(next) +
          " look replace the " +
          style(prior) +
          " direction, or should we combine both styles?"
        : next.category === "Context" && next.question
          ? next.question
          : prior
            ? "Should “" +
              next.value +
              "” replace “" +
              prior.value +
              "”, or should we keep the original scope?"
            : "Should we include “" +
              next.value
                .replace(/^maybe (?:add )?/i, "")
                .replace(/ later$/i, "") +
              "” in this release?",
  );
  if (
    proposed.some(
      (c) =>
        /payments?|checkout/i.test(c.next.value) &&
        c.next.category !== "Exclusion",
    ) &&
    !claims.some(
      (c) =>
        c.status === "Confirmed" &&
        c.category !== "Exclusion" &&
        /stripe|paypal|razorpay|gateway|provider/i.test(c.value),
    )
  )
    questions.push("Which payment provider should we plan for?");
  if (
    proposed.some((c) =>
      ["Feature", "Deliverable"].includes(c.next.category),
    ) &&
    base.some((c) => c.category === "Budget" || c.category === "Timeline")
  )
    questions.push(
      "If the extra work affects cost or timing, which priorities should we preserve?",
    );
  const bullets = (s: string[]) => s.map((x) => "- " + x).join("\n");
  const reply = [
    "Thanks for the update. Here’s my understanding before we change the scope.",
    proposed.length
      ? "Proposed changes for your approval\n" +
        bullets(
          proposed.map((c) =>
            c.prior ? c.prior.value + " → " + c.next.value : c.next.value,
          ),
        )
      : "",
    keep.length
      ? "I suggest keeping the original scope\n" +
        bullets(
          keep.map((c) =>
            c.prior
              ? "Keep “" +
                c.prior.value +
                "” instead of “" +
                c.next.value +
                "”."
              : "Leave “" + c.next.value + "” out of this revision.",
          ),
        )
      : "",
    questions.length
      ? "Could you clarify the following?\n" +
        questions.map((q, i) => i + 1 + ". " + q).join("\n")
      : "",
    "Please confirm before I revise the brief.",
  ]
    .filter(Boolean)
    .join("\n\n");
  const record = changes
    .map((c) =>
      [
        "### " +
          c.kind +
          " · " +
          (choices[c.next.id] ||
            (c.kind === "Repeated" ? "unchanged" : "unreviewed")),
        ...(c.prior?.evidence || []).map((e) => "Original — “" + e.quote + "”"),
        ...c.next.evidence.map((e) => "Follow-up — “" + e.quote + "”"),
      ].join("\n"),
    )
    .join("\n\n");
  const draft = [
    "# Proposed revision · awaiting client approval",
    ...sections(claims).map((s) => "## " + s.title + "\n" + s.body),
    "## Checklist\n" + bullets(after.map((c) => "[ ] " + c.value)),
    "## Open decisions\n" + bullets([...unresolved(claims), ...questions]),
    "## Review history\n" + record,
    "## Draft reply\n" + reply,
  ].join("\n\n");
  return {
    claims,
    proposed,
    keep,
    ask,
    pending,
    before,
    after,
    removed,
    questions,
    reply,
    draft,
  };
}
