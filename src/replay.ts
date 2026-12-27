import type { Claim } from "./types";
import { tasks, sections, unresolved } from "./pipeline";
import { negative, tentative } from "./extract";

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
    | "Uncertain"
    | "Repeated"
    | "Clarification";
  allow: boolean;
};

function terms(s: string) {
  const parts =
    s
      .toLowerCase()
      .replace(/\b(checkout|payments?|pay online)\b/g, "payment")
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
      const uncertain =
        next.status !== "Confirmed" ||
        tentative.test(text) ||
        /\b(undecided|not confirmed|not decided|haven['’]t decided|consider|potentially|possibly|perhaps)\b/i.test(
          text,
        );
      const blocked =
        next.category === "Context" ||
        (negative.test(text) && next.category !== "Exclusion");
      const kind = uncertain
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
        allow: !uncertain && !blocked && kind !== "Repeated",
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
  const questions = ask.map(({ prior, next }) =>
    prior
      ? "Should “" +
        next.value +
        "” replace “" +
        prior.value +
        "”, or should we keep the original scope?"
      : "Should we include “" +
        next.value.replace(/^maybe (?:add )?/i, "").replace(/ later$/i, "") +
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
