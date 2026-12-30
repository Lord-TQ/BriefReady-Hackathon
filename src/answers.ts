import { nativeNegative, nativeTentative } from "./understand/multilingual";
import { understand } from "./understand/workItems";
import { rank, selectQuestions } from "./generate/questions";
import { buildDependencyGraph } from "./generate/dependencies";
import { enforce } from "./verify/eligibility";
import { byGemini, verifyClaims } from "./verify/qualityGate";
import { evaluateReadiness } from "./generate/readiness";
import { recommend } from "./generate/recommendations";
import { understandingChecks } from "./generate/understanding";
import type { Claim, Result } from "./types";
import { injection, negative, span, tentative, vague } from "./extract";
import { calendar, money } from "./facts";
import { gaps } from "./ontology";

export type Ask = {
  id: string;
  category: string;
  question: string;
  canonical?: string;
  affects: string[];
};
export type Answers = Record<string, string>;
export const unsure = "Not sure yet";

export const asks = (claims: Claim[]): Ask[] =>
  claims.map((c) => ({
    id: c.id,
    category: c.category,
    question: c.localizedQuestion ?? c.question ?? "",
    ...(c.localizedQuestion ? { canonical: c.question } : {}),
    affects: c.affects ?? [],
  }));

// The link holds only the questions. A URL fragment is never sent to a server.
export function pack(list: Ask[]) {
  const bytes = new TextEncoder().encode(
    JSON.stringify(
      list.map((a) => [
        a.id,
        a.category,
        a.question,
        a.affects,
        ...(a.canonical ? [a.canonical] : []),
      ]),
    ),
  );
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
export function unpack(code: string): Ask[] | undefined {
  try {
    if (code.length > 12000) return;
    const raw = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
    const data = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))),
    );
    const text = (s: unknown) => typeof s === "string" && s.length < 600;
    if (
      !Array.isArray(data) ||
      !data.length ||
      data.length > 5 ||
      !data.every(
        (r) =>
          Array.isArray(r) &&
          r.slice(0, 3).every(text) &&
          r[2] &&
          Array.isArray(r[3]) &&
          r[3].length < 9 &&
          r[3].every(text) &&
          (r.length === 4 || (r.length === 5 && text(r[4]))),
      )
    )
      return;
    return data.map(([id, category, question, affects, canonical]) => ({
      ...(canonical ? { canonical } : {}),
      id,
      category,
      question,
      affects,
    }));
  } catch {
    return;
  }
}

const closed = (q: string) =>
  /^(?:should|can|could|is|are|do|does|will)\b/i.test(q) &&
  !/\bor\b/i.test(q) &&
  !/^could you clarify/i.test(q);
// Quick replies. `many` lets several be combined.
export function choices(a: Ask): { options: string[]; many?: boolean } {
  const q = a.canonical ?? a.question;
  if (/able to do on the site/i.test(q))
    return {
      options: ["Read about us", "Contact form", "Buy online", "Book online"],
      many: true,
    };
  if (/which pages/i.test(q))
    return { options: ["Home", "About", "Services", "Contact"], many: true };
  if (/buy online or only browse/i.test(q))
    return { options: ["Buy online", "Browse only"] };
  if (/^who will provide/i.test(q))
    return { options: ["I will provide them", "You will provide them"] };
  if (/file formats/i.test(q))
    return { options: ["SVG", "PNG", "PDF"], many: true };
  if (/payment provider/i.test(q))
    return { options: ["Stripe", "Razorpay", "PayPal"] };
  if (closed(q)) return { options: ["Yes", "No"] };
  return { options: [] };
}

export const reply = (list: Ask[], answers: Answers) =>
  list
    .filter((a) => answers[a.id]?.trim())
    .map(
      (a) =>
        list.indexOf(a) + 1 + ". " + a.question + "\n" + answers[a.id].trim(),
    )
    .join("\n\n");

// Read a pasted reply: the questions with answers beneath, or numbered answers.
export function readReply(text: string, list: Ask[]): Answers {
  const out: Answers = {};
  const clean = text.replace(/\r/g, "").replace(/^[ \t]*>[ \t]?/gm, "");
  const found = list
    .map((a) => ({ a, at: clean.indexOf(a.question) }))
    .filter((f) => f.at >= 0)
    .sort((x, y) => x.at - y.at);
  const tidy = (s: string) =>
    s.replace(/^[\s:–-]*(?:(?:answer|a|ans)\s*:\s*)?/i, "").trim();
  if (found.length) {
    found.forEach(({ a, at }, i) => {
      const value = tidy(
        clean
          .slice(at + a.question.length, found[i + 1]?.at)
          .replace(found[i + 1] ? /\n\s*\d{1,2}[.)]?\s*$/ : /$^/, ""),
      );
      if (value) out[a.id] = value;
    });
    return out;
  }
  const marks = [...clean.matchAll(/^[ \t]*(\d{1,2})[.):][ \t]*/gm)];
  marks.forEach((m, i) => {
    const a = list[+m[1] - 1];
    const value = tidy(
      clean.slice(m.index! + m[0].length, marks[i + 1]?.index),
    );
    if (a && value) out[a.id] ??= value;
  });
  return out;
}

const voice = (s: string) =>
  s
    .replace(/^(?:i|we)(?:['’]ll| will| can)\b/i, "Client will")
    .replace(/^you(?:['’]ll| will| can)?\b/i, "Freelancer will");
const yes =
  /^(?:हाँ|हां|हो|haan|ha|হ্যাঁ|હા|ஆம்|అవును|yes|yep|yeah|sure|correct|confirmed|please do)(?:,? please)?[.!\s]*$/i;
const no =
  /^(?:नहीं|नाही|नको|nahi|nahin|না|ના|இல்லை|లేదు|no|nope|not needed|no thanks?)[.!\s]*$/i;

// Why an answer cannot be confirmed yet, with the question that would settle it.
function doubt(c: Claim, answer: string): [string, string?] | undefined {
  if (injection.test(answer))
    return ["The answer contains instruction-like text."];
  if (
    nativeTentative.test(answer) ||
    /पता नहीं|माहित नाही|तय नहीं|খবর নেই|জানি না|ખબર નથી|தெரியாது|తెలియదు|not sure|pata nahi/i.test(
      answer,
    ) ||
    tentative.test(answer) ||
    /\b(?:not sure|don['’]?t know|no idea|you (?:decide|choose)|whatever|anything)\b/i.test(
      answer,
    )
  )
    return ["The client has not decided yet."];
  if (c.category === "Timeline" && calendar(answer) === undefined)
    return [
      "The answer has no exact calendar date.",
      "What exact date, including the year, should we plan for?",
    ];
  if (c.category === "Budget" && !money(answer).some((m) => m.currency))
    return [
      "The answer has no exact amount and currency.",
      "What amount and currency are approved?",
    ];
  if (
    c.value === "Online sales" &&
    !/^(?:buy online|browse only|only browse|sell online|online sales|online shopping)$/i.test(
      answer,
    ) &&
    !/only browse|browse only|buy online|purchase online|sell online|सिर्फ देख|फक्त पाह|sirf dekh/i.test(
      answer,
    )
  )
    return [
      "Please select a sales option or clarify the intended purchase flow.",
    ];
  if ((yes.test(answer) || no.test(answer)) && !closed(c.question ?? ""))
    return ["The answer does not settle the question."];
  const left = answer.replace(new RegExp(vague.source, "gi"), "");
  if (!/[\p{L}\p{N}]{3}/u.test(left) && left !== answer)
    return ["“" + answer + "” still needs a more precise definition."];
}

// An answer can add work with decisions of its own: "Buy online" needs a
// payment provider. Leave out the wording of earlier questions, which would
// make their decisions look covered.
function unlocked(result: Result, claims: Claim[], answers: string[]) {
  const last = Math.max(0, ...claims.map((c) => parseInt(c.id.slice(1)) || 0));
  const before = result.request ?? result.source;
  const text = [
    before,
    ...claims
      .filter((c) => c.decision)
      .flatMap((c) => c.evidence)
      .map((e) => e.quote),
    ...answers,
  ].join("\n");
  const known = new Set(
    gaps({ text: before, claims: result.claims }).map((gap) => gap.decision),
  );
  return gaps({ text, claims })
    .filter((gap) => !known.has(gap.decision))
    .map((gap, i): Claim => ({
      ...gap,
      id: "R" + String(last + i + 1).padStart(2, "0"),
      status: "Missing",
      evidence: [],
    }));
}

// Fit answers sent earlier to the findings as they are now. A new analysis
// numbers its findings again, so an id alone could settle the wrong one. Pass
// the returned list and answers to applyAnswers, and show what is left over.
export function matchAnswers(sent: Ask[], answers: Answers, claims: Claim[]) {
  const wording = (ask: Ask) => ask.canonical ?? ask.question;
  const list = asks(claims.filter((c) => c.status !== "Confirmed"));
  const matched: Answers = {};
  const left = sent.filter((ask) => {
    if (!answers[ask.id]?.trim()) return false;
    const same = list.filter(
      (open) => wording(open) === wording(ask) && !(open.id in matched),
    );
    const target = same.find((open) => open.id === ask.id) ?? same[0];
    if (target) matched[target.id] = answers[ask.id];
    return !target;
  });
  return { list, answers: matched, left };
}

// Client answers join the evidence below the untouched request, so existing
// offsets stay valid and every answer can be traced to its own words.
export function applyAnswers(
  result: Result,
  claims: Claim[],
  list: Ask[],
  answers: Answers,
): Result {
  let source = result.source;
  let next = claims;
  for (const ask of list) {
    const answer = answers[ask.id]?.trim();
    const target = next.find((c) => c.id === ask.id);
    if (!answer || !target || target.status === "Confirmed") continue;
    source += "\n\nClient answer · " + ask.question + "\n";
    const at = source.length;
    source += answer;
    const quote = (text = answer, from = 0) => span(source, at + from, text);
    const problem = doubt(target, answer);
    const base = {
      ...target,
      status: "Confirmed" as Claim["status"],
      reason: "",
      conflict: undefined,
      withheld: undefined,
      question: "",
      localizedQuestion: undefined,
    };
    const label = target.status === "Missing" ? target.value + ": " : "";
    const siblings = next.filter(
      (c) => c.status !== "Confirmed" && c.question === target.question,
    );
    let made: Claim[];
    if (problem)
      made = [
        {
          ...target,
          status: "Unclear",
          value: target.status === "Missing" ? label + answer : target.value,
          reason: problem[0],
          localizedQuestion: problem[1] ? undefined : target.localizedQuestion,
          question: problem[1] ?? target.question,
          evidence: [...target.evidence, quote()],
        },
      ];
    else if (
      closed(target.question ?? ask.question) &&
      (yes.test(answer) || no.test(answer))
    ) {
      const wanted = siblings.find((c) => c.category !== "Exclusion") ?? target;
      const refused = siblings.find((c) => c.category === "Exclusion");
      const keep = yes.test(answer) ? wanted : (refused ?? wanted);
      made = [
        {
          ...base,
          id: target.id,
          category: yes.test(answer) ? keep.category : "Exclusion",
          value:
            yes.test(answer) || refused
              ? keep.value
              : "Not included: " + keep.value,
          evidence: [...siblings.flatMap((c) => c.evidence), quote()],
        },
      ];
    } else if (
      target.value === "Site features" ||
      target.value === "File formats"
    ) {
      made = [...answer.matchAll(/[^,;\n]+/g)].flatMap((m, i) => {
        const text = m[0].trim().replace(/^(?:and|[-•*])\s+/i, "");
        if (!text) return [];
        return [
          {
            ...base,
            // A dot, because "R03-2" would clash with the second task of R03.
            id: i ? target.id + "." + (i + 1) : target.id,
            category:
              nativeNegative.test(text) || negative.test(text)
                ? ("Exclusion" as const)
                : target.value === "Site features"
                  ? ("Feature" as const)
                  : ("Deliverable" as const),
            value: text,
            evidence: [quote(text, m.index! + m[0].indexOf(text))],
          },
        ];
      });
    } else
      made = [
        {
          ...base,
          category:
            target.value === "Online sales"
              ? nativeNegative.test(answer) ||
                /सिर्फ देख|फक्त पाह|sirf dekh/i.test(answer) ||
                /\bonly browse|browse only|no\b|not\b/i.test(answer)
                ? "Exclusion"
                : "Feature"
              : target.category,
          // Nothing of a rejected value may survive the answer.
          value:
            ["Timeline", "Budget"].includes(target.category) ||
            target.withheld === "failed"
              ? answer
              : (label ||
                  (target.category === "Design"
                    ? target.value + ": "
                    : target.value + " — ")) +
                (target.category === "Responsibility" ? voice(answer) : answer),
          evidence: [...target.evidence, quote()],
        },
      ];
    if (!made.length) continue;
    const drop = problem ? [target] : siblings;
    next = next.flatMap((c) =>
      c === target ? made : drop.includes(c) ? [] : [c],
    );
  }
  const reviewed = byGemini(result.mode);
  next = enforce(source, next, { reviewed });
  next = [...next, ...unlocked(result, next, Object.values(answers))];
  const derived = understand(source, next);
  const { boosts: dependencyBoosts, ...dependencies } = buildDependencyGraph(
    next,
    derived.workItems,
    [],
    source,
  );
  // Findings from the earlier result stay as they were.
  next = next.map((c) => ({ ...c }));
  rank(next, dependencyBoosts);
  const selection = selectQuestions(next);
  const nextById = new Map(next.map((c) => [c.id, c]));
  const questions = selection.questions.map((q) => nextById.get(q.id)!);
  const verification = verifyClaims(source, next, result.warnings, {
    reviewed,
  });
  const readiness = evaluateReadiness(
    next,
    derived.workItems,
    verification,
    dependencies,
    { currentRevision: result.sourceRevision ?? 1 },
  );
  return {
    ...result,
    request: result.request ?? result.source,
    source,
    claims: next,
    ...derived,
    questions,
    suppressedQuestions: selection.suppressed,
    deferredQuestions: selection.deferred,
    dependencies,
    verification,
    readiness,
    ...recommend(next, verification),
    understandingChecks: understandingChecks(source, next, verification),
  };
}
