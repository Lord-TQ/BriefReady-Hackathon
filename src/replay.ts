import type { Claim } from "./types";
import { tasks, sections, unresolved } from "./pipeline";
import {
  boundary,
  unparsed,
  injection,
  negative,
  protects,
  reported,
  span,
  tentative,
} from "./extract";
import {
  bare,
  calendar,
  several,
  concrete,
  covers,
  equal,
  excludes,
  item,
  money,
  quoted,
  resold,
  sameTerm,
  slot,
  swap,
  wares,
} from "./facts";
import { clashes, directions, hollow, undecorated } from "./style";

export const baseline =
  "Build a fitness app for Android. Add workout tracking. No online payments in the first release. Budget ₹1,20,000. Launch by 28 February 2027.";
export const followup =
  "Add online payments in the first release. Add a trainer dashboard. Launch by 15 February 2027. Maybe add diet plans later.";

export type Choice = "propose" | "keep" | "ask";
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
    | "New exclusion"
    | "Changed"
    | "Design change"
    | "Provider change"
    | "Scope conflict"
    | "Conflict"
    | "New context"
    | "Uncertain"
    | "Repeated"
    | "Clarification";
  allow: boolean;
  clarification?: string;
  // Other original findings settled by the same answer, such as a second
  // conflicting deadline.
  settles?: string[];
};

const loginPattern =
  /\b(google|outlook|microsoft|apple|github|facebook|linkedin|saml|email)(?=\s+(?:log[- ]?in|sign[- ]?in|authentication|sso)\b)|(?<=\b(?:log|sign)[- ]?in (?:with|via|using) )(google|outlook|microsoft|apple|github|facebook|linkedin|email)\b/i;
const payPattern = /\b(stripe|paypal|razorpay|paytm|braintree|adyen)\b/i;
// Choosing a second provider can mean replacing the first or offering both.
function provider(c: Claim) {
  for (const [kind, pattern] of [
    ["login", loginPattern],
    ["payments", payPattern],
  ] as const) {
    // One sentence can hold several items. Trust the quote for a brand only when
    // this finding is itself about login or payments.
    const raw = (c.value.match(pattern) ??
      (/\b(?:log|sign)[- ]?in\b|\bauth|\bsso\b|\bpay|checkout|gateway/i.test(
        c.value,
      )
        ? quoted(c).match(pattern)
        : null))?.[0];
    if (raw)
      return { kind, name: raw[0].toUpperCase() + raw.slice(1).toLowerCase() };
  }
}
const additive =
  /\b(?:also|alongside|as well|in addition|too|another|additional|extra|(?:one|two|three|\d+|some|a few) more)\b/i;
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

// The visual direction a finding asks for and the one it turns down. "Two
// posters in a vintage style" sets a direction without a Design finding.
function look(c: Claim) {
  if (c.category !== "Design")
    return ["Deliverable", "Feature"].includes(c.category)
      ? directions(c.value)
      : directions("");
  const named = directions(c.value, true);
  const told = directions(quoted(c), true);
  if (!named.hits.length) return told;
  return {
    ...named,
    rejected: [...new Set([...named.rejected, ...told.rejected])].filter(
      (w) => !named.wanted.includes(w),
    ),
  };
}
const styled = (c: Claim) => c.category === "Design" && !!look(c).hits.length;
const against = (c: Claim) => styled(c) && !look(c).wanted.length;
const shared = (a: string[], b: string[]) => a.filter((w) => b.includes(w));
// "Modern" may be the only quoted word. Read the request around it to learn
// whether it describes the product, a logo or a poster.
function dressed(c: Claim, all: Claim[]) {
  const e = c.evidence[0];
  if (!e) return;
  const { wanted, rejected } = look(c);
  const around = all
    .flatMap((x) => x.evidence)
    .filter((x) => x.start <= e.start && x.end >= e.end)
    .reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a), e);
  return directions(around.quote, true).hits.find((h) =>
    [...wanted, ...rejected].includes(h.word),
  )?.target;
}
const apart = (a?: string, b?: string) => !!a && !!b && a !== b;
const listed = (words: string[], join = "and") =>
  words.join(", ").replace(/, (?=[^,]*$)/, " " + join + " ");
const names = (words: string[], join = "and") =>
  words
    .map((w) => "“" + w + "”")
    .join(", ")
    .replace(/, (?=[^,]*$)/, " " + join + " ");

// "Vintage instead of modern" is a design decision, already read above. Only
// report a substitution when the work itself changes.
function traded(text: string) {
  const pair = swap(text);
  if (!pair) return;
  const sides = [pair.from, pair.to];
  if (sides.some((x) => hollow(undecorated(x)))) return;
  return sides.some((x) => directions(x, true).hits.length) &&
    equal(item(undecorated(pair.from)), item(undecorated(pair.to)))
    ? undefined
    : pair;
}

const amends =
  /\b(?:actually|scratch that|on second thoughts?|sorry|i mean|correction|wait)\b/i;
// Read visual direction once per message, whichever extractor ran. "I want a
// vintage website" changes the look of an agreed website, not the website.
function restyle(source: string, findings: Claim[]) {
  let out = findings;
  type Look = {
    target?: string;
    wanted: string[];
    rejected: string[];
    open: boolean;
    loose: boolean;
    evidence: Claim["evidence"];
  };
  const seen: Look[] = [];
  for (const m of source.matchAll(/[^.!?;\n]+/g)) {
    const text = m[0].trim();
    if (!text || injection.test(text)) continue;
    const found = directions(text, true);
    if (!found.hits.length) continue;
    const ev = span(source, m.index! + m[0].indexOf(text), text);
    const inside = (c: Claim) =>
      c.evidence.some((e) => e.start < ev.end && e.end > ev.start);
    out = out.flatMap((c) => {
      if (!inside(c)) return [c];
      if (styled(c)) return [];
      if (!work.includes(c.category) && c.category !== "Context") return [c];
      // "A website would suit us better" only frames the new style. The Design
      // finding below quotes the whole sentence.
      const framed = (value: string) => {
        const { head, act } = item(
          value
            .split(/\b(?:because|since|so that)\b/i)[0]
            .replace(/\b(?:be|look|feel)\s*$/i, ""),
        );
        return (
          c.status === "Unclear" &&
          !act &&
          /\b(?:would|should|must|could|is|are|was|be|look|feel)\b/i.test(
            value,
          ) &&
          (single.test(head ?? "") ||
            /^(?:is|are|was)\b|\b(?:be|look|feel)$/i.test(value))
        );
      };
      const hits = directions(c.value, true).hits;
      if (hits.length && hits.every((h) => h.loose)) return [c];
      const value = hits.length ? undecorated(c.value) : c.value;
      return (hits.length && hollow(value)) || framed(value)
        ? []
        : [{ ...c, value }];
    });
    const targets = [...new Set(found.hits.map((h) => h.target))];
    const main = targets.find(Boolean);
    for (const target of targets.length > 1 && targets.includes(undefined)
      ? targets.filter(Boolean)
      : targets) {
      const hits = found.hits.filter((h) => (h.target ?? main) === target);
      const has = (w: string) => hits.some((h) => h.word === w);
      const next: Look = {
        target,
        wanted: found.wanted.filter(has),
        rejected: found.rejected.filter(has),
        open: found.open,
        loose: hits.every((h) => h.loose),
        evidence: [ev],
      };
      const known = seen.filter((l) => !apart(l.target, target));
      const last = known.at(-1);
      const revised =
        !!last && !!next.wanted.length && amends.test(text) && !next.open;
      // "Modern" in one sentence and "vintage" in the next contradict each
      // other unless the client corrects the first.
      if (
        !last ||
        (!revised &&
          (next.loose !== last.loose || clashes(last.wanted, next.wanted)))
      ) {
        seen.push(next);
        continue;
      }
      const wanted = revised
        ? next.wanted
        : [...new Set([...last.wanted, ...next.wanted])].filter(
            (w) => !next.rejected.includes(w),
          );
      Object.assign(last, {
        target: last.target ?? target,
        wanted,
        rejected: [...new Set([...last.rejected, ...next.rejected])].filter(
          (w) => !wanted.includes(w),
        ),
        open: next.open || (last.open && !revised),
        loose: last.loose && next.loose,
        // The sentence that decides comes first.
        evidence: revised ? [ev, ...last.evidence] : [...last.evidence, ev],
      });
    }
  }
  const taken = new Set(out.map((c) => c.id));
  return [
    ...out,
    ...seen.map((l) => {
      let id = "D" + l.evidence[0].start;
      while (taken.has(id)) id += "a";
      taken.add(id);
      return {
        id,
        category: "Design" as const,
        value: l.wanted.length
          ? listed(l.wanted, l.open ? "or" : "and")
          : "not " + l.rejected.join(" or "),
        status: "Unclear" as const,
        reason: l.loose ? goods : "The visual direction needs confirmation.",
        evidence: l.evidence,
      };
    }),
  ].sort((a, b) => a.evidence[0].start - b.evidence[0].start);
}
// "A vintage clothing website" can describe the clothes.
const goods = "This may describe what the client sells.";

// "Not sure about the launch date" and "keep the budget the same" concern an
// existing field. File them there instead of treating them as new scope.
function topics(findings: Claim[]) {
  return findings.map((c) => {
    // "Don't remove Google login" keeps it, however the extractor filed it.
    if (
      work.concat("Constraint").includes(c.category) &&
      protects.test(quoted(c))
    )
      return {
        ...c,
        category: "Feature" as const,
        value: "Keep " + bare(quoted(c).trim().replace(protects, "")),
      };
    const topic =
      /\b(?:launch date|deadline|timeline|delivery date|due date|schedule)\b/i.test(
        c.value,
      )
        ? "Timeline"
        : /\bbudget\b/i.test(c.value)
          ? "Budget"
          : undefined;
    const head = item(c.value).head ?? "";
    const about =
      c.category === "Scope" ||
      (c.category === "Exclusion" && /\bno changes?\b/i.test(c.value)) ||
      (["Feature", "Deliverable"].includes(c.category) &&
        /^(?:budget|deadline|timeline|schedule|date)$/.test(head));
    return topic && about
      ? {
          ...c,
          category: topic as Claim["category"],
          status: "Unclear" as const,
          reason: "The follow-up gives no exact value.",
        }
      : c;
  });
}

// "Apple login instead of Google login" is one decision with two halves.
// Quote the whole clause so neither half can be reviewed alone.
function pairs(source: string, findings: Claim[]) {
  let out = findings;
  const verbs =
    "add|include|build|create|use|make|keep|fix|remove|drop|replace|swap|launch|deliver|maybe|budget";
  const split = new RegExp(
    String.raw`(?:,\s*(?:(?:and|but)\s+)?|\s+(?:and|but)\s+)(?=(?:${verbs}|no|i|we|you)\b)`,
    "i",
  );
  for (const sentence of source.matchAll(/(?:[^.!?;\n]|\.(?=\d))+/g)) {
    let cursor = 0;
    for (const raw of sentence[0].split(split)) {
      const at = sentence[0].indexOf(raw, cursor);
      cursor = at + raw.length;
      const clause = raw
        .replace(/^[^\p{L}\p{N}₹$€£]+/u, "")
        .replace(/[\s,]+$/, "");
      const pair = traded(clause);
      if (!pair || injection.test(clause)) continue;
      const ev = span(
        source,
        sentence.index! + at + raw.indexOf(clause),
        clause,
      );
      const group = out.filter(
        (c) =>
          !dated.includes(c.category) &&
          !styled(c) &&
          c.evidence.some((e) => e.start < ev.end && e.end > ev.start),
      );
      if (!group.length) continue;
      const main =
        group.find((c) => ["Feature", "Deliverable"].includes(c.category)) ??
        group[0];
      out = out
        .filter((c) => c === main || !group.includes(c))
        .map((c) =>
          c === main
            ? {
                ...c,
                category:
                  c.category === "Context"
                    ? "Constraint"
                    : c.category === "Exclusion"
                      ? "Feature"
                      : c.category,
                value: clause,
                evidence: [ev],
              }
            : c,
        );
    }
  }
  return out;
}

// A model may quote "launch by 15 March" and leave out "we still… as agreed", or
// "we need a blog" without "my boss says". Restore the words that change what a
// finding means before it is compared.
function framing(source: string, findings: Claim[]) {
  const points = Array.from(source);
  let out = findings;
  for (const m of source.matchAll(/(?:[^.!?;\n]|\.(?=\d))+/g)) {
    const text = m[0].trim();
    if (!text || injection.test(text)) continue;
    const ev = span(source, m.index! + m[0].indexOf(text), text);
    const inside = out.filter((c) =>
      c.evidence.every((e) => e.start >= ev.start && e.start < ev.end),
    );
    const premise =
      inside.length === 1 &&
      (agreed.test(text) || insists.test(text)) &&
      !/\b(?:but|except|apart from)\b/i.test(text);
    if (!premise && !reported.test(text) && !/^(?:if|unless)\b/i.test(text))
      continue;
    out = out.map((c) => {
      if (!inside.includes(c)) return c;
      const end = premise
        ? Math.max(ev.end, c.evidence[0].end)
        : c.evidence[0].end;
      return {
        ...c,
        evidence: [
          { quote: points.slice(ev.start, end).join(""), start: ev.start, end },
        ],
      };
    });
  }
  return out;
}

// "We rethought the loyalty program, please add it" needs both halves to be
// understood. The link is inferred, so the client still has to confirm it.
function referents(source: string, findings: Claim[]) {
  const points = Array.from(source);
  const ordered = [...findings].sort(
    (a, b) => a.evidence[0].start - b.evidence[0].start,
  );
  const gone = new Set<Claim>();
  const linked = new Map<Claim, Claim>();
  ordered.forEach((c, i) => {
    if (
      dated.includes(c.category) ||
      !/\b(?:it|them|that|this)\b/i.test(c.value) ||
      item(c.value).terms.size
    )
      return;
    const before = ordered
      .slice(0, i)
      .findLast(
        (b) =>
          !gone.has(b) &&
          !dated.includes(b.category) &&
          item(b.value).terms.size,
      );
    if (!before) return;
    const start = before.evidence[0].start,
      end = Math.max(c.evidence[0].end, before.evidence[0].end);
    const quote = points.slice(start, end).join("");
    // Look back one sentence at most.
    if ((quote.match(/[.!?;\n]+(?=\s*\S)/g) ?? []).length > 1) return;
    gone.add(before);
    linked.set(c, {
      ...c,
      value: quote.replace(/\s+/g, " "),
      status: "Unclear",
      reason: "The request refers back to something mentioned earlier.",
      evidence: [{ quote, start, end }],
    });
  });
  return findings.filter((c) => !gone.has(c)).map((c) => linked.get(c) ?? c);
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
  findings = referents(
    source,
    pairs(source, restyle(source, framing(source, topics(findings)))),
  );
  for (const part of source.matchAll(/[^.!?;\n]+/g)) {
    const s = part[0];
    if (injection.test(s) || negative.test(s)) continue;
    const sale =
      s.match(
        /\b(?:the\s+)?([\p{L}][\p{L}-]*)\s+(?:i['’]?m|i am|we['’]?re|we are)\s+selling\b/iu,
      ) ??
      s.match(
        /\b(?:we sell|i sell|i['’]?m selling|i am selling|we['’]?re selling|we are selling)\s+(?:(?:vintage|retro|modern|classic|old|new|used|handmade)\s+)?([\p{L}][\p{L}-]*)\b/iu,
      );
    const evidence = (m: RegExpMatchArray) =>
      span(source, part.index! + m.index!, m[0]);
    // "So I can sell my steel dolls" matters when the original sells wooden ones.
    const sold = wares(s);
    const lines = original.match(/[^.!?;\n]+/g) ?? [];
    const earlier = lines.find((t) => resold(t, s));
    const about = (c: Claim) =>
      (c.category === "Context" ||
        (c.category === "Scope" && c.status === "Unclear")) &&
      wares(c.value)?.noun === sold?.noun &&
      c.evidence.some((e) => s.includes(e.quote) || e.quote.includes(s.trim()));
    // The original already says they sell this.
    if (
      sold &&
      !earlier &&
      !tentative.test(s) &&
      lines.some((t) => wares(t)?.noun === sold.noun)
    ) {
      findings = findings.filter((c) => !about(c));
      continue;
    }
    if (earlier && !tentative.test(s)) {
      const from = s.search(/\b(?:(?:i|we)\b[^,]{0,30}?\s)?sell(?:ing)?\b/i);
      findings = findings.filter((c) => !about(c));
      findings.push({
        id: "P" + part.index,
        category: "Context",
        value: "Selling " + sold!.phrase,
        status: "Unclear",
        reason: "The product differs from the original request.",
        question:
          "The original mentions “" +
          wares(earlier)!.phrase +
          "” and this message says “" +
          sold!.phrase +
          "”. Are you switching products, or selling both?",
        evidence: [span(source, part.index! + from, s.slice(from, sold!.end))],
      });
      continue;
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

function release(c: Claim) {
  const tag = c.value
    .toLowerCase()
    .match(
      /\b(first|second|third|initial|next|later|future) (?:release|phase|version)\b|\b(?:phase|version|release|v)\s*(\d+)\b/,
    );
  return (
    tag?.[2] ||
    (
      {
        first: "1",
        initial: "1",
        second: "2",
        third: "3",
        next: "later",
        later: "later",
        future: "later",
      } as Record<string, string>
    )[tag?.[1] || ""]
  );
}

const work = ["Deliverable", "Feature", "Exclusion", "Scope"];
const dated = ["Budget", "Timeline"];
const paying = /payment|stripe|checkout|paypal|razorpay/i;
// Verbs that take agreed work out of scope. "Drag and drop" is a feature.
const removal =
  /\b(?:remov(?:e|ing)|drop(?:ping)?|scrap|ditch|cancel|delete|leave out|take out|get rid of|cut)\b/i;
const deferral = /\b(?:move|push|postpone|defer|shift|delay|wait)\b/i;
const repairs = /\b(?:fix|repair|speed up|optimise|optimize)\b/i;
const directs =
  /^(?:please\s+)?(?:add|include|build|create|fix|make|use|keep|implement|integrate|design|replace)\b/i;
const extraCopy =
  /\b(?:another|additional|extra|second (?!release|phase|version)|(?:one|two|three|\d+|some|a few) more)\b/i;
const doubt =
  /\b(?:maybe|might|perhaps|possibly|probably|potentially|not sure|unsure|undecided|not decided|rethink|second thoughts|optional|if|unless|later|reconsider|thinking (?:about|of)|shayad|do (?:we|i|you) (?:really |still |even )?(?:need|want)|is .{1,40} (?:needed|necessary|worth))\b/i;
const agreed = /\bas (?:we )?(?:agreed|discussed|planned|said|before)\b/i;
const insists = /\b(?:stays?|still|remains?|same|unchanged)\b/i;
const unchanged =
  /\b(?:stays?|remains?|keep|kept|keeping|leave)\b.*\b(?:same|unchanged|as (?:it )?(?:is|was|before|agreed|planned|discussed))\b|\b(?:budget|deadline|timeline|schedule|scope|date)\b.*\b(?:same|unchanged)\b|\bsame (?:budget|deadline|timeline|date|scope)\b|\bno changes?\b/i;
const reference =
  /\b(?:something|anything|looks?|feels?|styled?)\b.*\blike\b|\b(?:similar to|inspired by|in the style of)\b/i;
const remark = /\b(?:is|are|it|them|about|whether|if|works?)\b/i;
const single =
  /^(?:app|website|logo|store|brochure|poster|flyer|platform|theme|homepage|banner)$/;

// A finding can name one item from a longer instruction. Prefer its own verb,
// then the verb in the quoted sentence.
function removes(c: Claim) {
  if (!work.includes(c.category)) return false;
  if (c.category === "Exclusion") return true;
  const text = directs.test(c.value) ? c.value : quoted(c);
  return (
    !traded(text) &&
    removal.test(
      text.replace(
        /\bdrag[- ]and[- ]drop|\bdrop[- ]?(?:downs?|shadows?|off|ship\w*)\b/gi,
        " ",
      ),
    )
  );
}
function owner(c: Claim) {
  const who = (s: string) =>
    s.match(
      /\b(i|we|client|customer|you|developer|designer|freelancer|agency)\b/i,
    )?.[1];
  const name = (who(quoted(c)) ?? who(c.value) ?? "").toLowerCase();
  return /^(?:i|we|client|customer)$/.test(name) ? "client" : name && "you";
}
const refuses = (c: Claim) =>
  /\b(?:will not|won['’]t|can ?not|can['’]t|unable to)\b/i.test(quoted(c));
const relative = (c: Claim) =>
  c.category === "Budget" &&
  !/\b(?:more than|at least)\b/i.test(quoted(c)) &&
  (/\b(?:increas|rais|reduc|lower|cut|decreas|extend|bump)\w*\b.*\b(?:by|of)\b/i.test(
    quoted(c),
  ) ||
    /\b(?:another|additional|extra)\s+(?:[₹$€£]|\d)|\d\S*\s+(?:more|less|extra)\b/i.test(
      quoted(c),
    ));
const subject = (c: Claim) =>
  item(
    c.category === "Responsibility"
      ? c.value.replace(
          /\b(?:supply|send|share|give|upload|hand over|not|myself|ourselves|yourself)\b/gi,
          " ",
        )
      : c.value,
  );
// Two findings state the same fact even when the wording differs.
function same(a: Claim, b: Claim) {
  if (dated.includes(a.category) || dated.includes(b.category))
    return (
      a.category === b.category &&
      slot(a) === slot(b) &&
      relative(a) === relative(b) &&
      sameTerm(a, b)
    );
  if (styled(a) || styled(b)) {
    const x = look(a),
      y = look(b);
    return (
      !!x.hits.length &&
      !!y.hits.length &&
      !y.open &&
      shared(x.wanted, y.wanted).length === y.wanted.length &&
      (y.wanted.length
        ? !shared(x.wanted, y.rejected).length
        : shared(x.rejected, y.rejected).length === y.rejected.length)
    );
  }
  const x = subject(a),
    y = subject(b);
  if (!x.terms.size || !y.terms.size)
    return a.value.toLowerCase().trim() === b.value.toLowerCase().trim();
  if (work.includes(a.category) && work.includes(b.category)) {
    if (removes(a) !== removes(b) || extraCopy.test(quoted(b))) return false;
    const later = release(b);
    if (removes(a))
      return (
        covers(x, y) &&
        !/\b(?:at all|ever|entirely|completely)\b/i.test(quoted(b)) &&
        (!release(a) || !later || release(a) === later)
      );
    if (later && later !== (release(a) ?? "1")) return false;
    if (y.act && (x.act === "repair") !== (y.act === "repair")) return false;
    if (y.count !== undefined && y.count !== (x.count ?? 1)) return false;
    return equal(x, y) || (x.head === y.head && covers(x, y));
  }
  const digits = (s: string) => s.match(/\d+/g)?.join() ?? "";
  return (
    a.category === b.category &&
    digits(a.value) === digits(b.value) &&
    equal(x, y) &&
    (a.category !== "Responsibility" ||
      (owner(a) === owner(b) && refuses(a) === refuses(b)))
  );
}

// Score how directly a follow-up refers to an earlier finding. Sharing an
// adjective or a brand is not enough: Google analytics does not change Google
// login, and a contact form does not replace an ordering form.
function rank(prior: Claim, next: Claim) {
  if (same(prior, next)) return 5;
  const a = subject(prior),
    b = subject(next);
  if (!a.terms.size || !b.terms.size) return 0;
  // "The login error is fixed now" bears on the agreed login fix.
  if (next.category === "Context" && a.act === "repair")
    return a.head === b.head && covers(a, b) ? 3 : 0;
  if (!work.includes(next.category) || !work.includes(prior.category)) {
    if (prior.category !== next.category) return 0;
    if (equal(a, b)) return 4;
    return a.head === b.head && (covers(a, b) || covers(b, a)) ? 3 : 0;
  }
  const pays = paying.test(prior.value) && paying.test(next.value);
  if (prior.category === "Exclusion") {
    if (removes(next)) return covers(b, a) ? 3 : pays ? 2 : 0;
    return covers(b, a) || (target(next) && target(next) === target(prior))
      ? 3
      : pays
        ? 2
        : 0;
  }
  if (removes(next))
    return equal(a, b)
      ? 4
      : a.head === b.head && covers(a, b)
        ? 3
        : (covers(b, a) && a.head === b.head) ||
            (pays && next.category === "Exclusion")
          ? 2
          : 0;
  if (b.act && (a.act === "repair") !== (b.act === "repair")) return 0;
  if (extraCopy.test(quoted(next))) return 0;
  if (equal(a, b)) return 4;
  if (a.head !== b.head) return 0;
  if (covers(a, b) || covers(b, a)) return 3;
  return prior.category === "Deliverable" &&
    single.test(a.head ?? "") &&
    !additive.test(quoted(next))
    ? 1
    : 0;
}

// "Make it 3 minutes" resizes an agreed "2 minute video".
const units = /^(?:minute|second|hour|page|word|slide|screen)$/;
function resizes(prior: Claim, next: Claim) {
  const a = subject(prior),
    b = subject(next);
  return (
    work.includes(prior.category) &&
    prior.category !== "Exclusion" &&
    a.count !== undefined &&
    b.count !== undefined &&
    b.terms.size > 0 &&
    [...b.terms].every((t) => units.test(t) && a.terms.has(t)) &&
    a.terms.size > b.terms.size
  );
}

type Match = {
  prior?: Claim;
  rank?: number;
  settles?: string[];
  options?: Claim[];
};
const ids = (list: Claim[], except: Claim) =>
  list.filter((c) => c !== except && c.status !== "Confirmed").map((c) => c.id);
function match(next: Claim, base: Claim[]): Match {
  const pool = base.filter(
    (b) =>
      b.status !== "Missing" &&
      (!release(b) ||
        !release(next) ||
        release(b) === release(next) ||
        deferral.test(quoted(next))),
  );
  if (styled(next)) {
    const { wanted, rejected } = look(next);
    const about = pool.filter(
      (c) => !apart(dressed(c, base), dressed(next, [next])),
    );
    const explicit = about.filter(styled);
    const known = explicit.length
      ? explicit
      : about.filter((c) => look(c).wanted.length);
    const has = (words: string[]) =>
      known.find((c) => shared(look(c).wanted, words).length);
    // Start from the style the client turned down, then the one that clashes.
    const prior =
      has(rejected) ??
      known.find((c) => clashes(look(c).wanted, wanted)) ??
      has(wanted) ??
      known.find((c) => look(c).wanted.length) ??
      known[0];
    return prior
      ? { prior, settles: known.filter((c) => c !== prior).map((c) => c.id) }
      : {};
  }
  if (dated.includes(next.category)) {
    const same = pool.filter((c) => slot(c) === slot(next));
    const exact = same.find((c) => sameTerm(c, next));
    const fixed = same.filter((c) => c.status === "Confirmed");
    if (!exact && fixed.length > 1) return { options: fixed };
    const prior = exact ?? fixed[0] ?? same.find(concrete) ?? same[0];
    return prior ? { prior, settles: ids(same, prior) } : {};
  }
  // "Something like Apple's site" cites a reference, not the client's own site.
  if (reference.test(next.value)) return {};
  const pair = traded(quoted(next));
  if (pair) {
    const from = item(pair.from);
    const named = pool.filter(
      (c) => c.category !== "Exclusion" && covers(item(c.value), from),
    );
    const prior =
      named.find((c) => work.includes(c.category)) ??
      named.find((c) => c.category !== "Context") ??
      named[0];
    if (prior) return { prior };
  }
  const resized = pool.filter((c) => resizes(c, next));
  if (resized.length === 1) return { prior: resized[0] };
  const part = target(next);
  if (part && next.category === "Performance") {
    const ruled = pool.find(
      (c) =>
        c.category === "Exclusion" &&
        c.status === "Confirmed" &&
        target(c) === part,
    );
    if (ruled) return { prior: ruled };
  }
  const vendor = provider(next);
  if (vendor && next.category !== "Exclusion" && !removes(next)) {
    const offered = pool.filter(
      (c) =>
        ["Feature", "Deliverable", "Constraint"].includes(c.category) &&
        provider(c)?.kind === vendor.kind,
    );
    if (offered.length) {
      if (additive.test(quoted(next))) return {};
      const known = offered.find((c) => provider(c)!.name === vendor.name);
      if (known || offered.length === 1) return { prior: known ?? offered[0] };
    }
  }
  const scored = pool
    .map((c) => ({ c, score: rank(c, next) }))
    .filter((s) => s.score)
    .sort((a, b) => b.score - a.score);
  const best = scored
    .filter((s) => s.score === scored[0].score)
    .map((s) => s.c);
  if (!best.length) {
    // An unclear remark can still be about one agreed item. It stays locked, so
    // this link only chooses the question to ask.
    const about =
      next.status !== "Confirmed" &&
      !item(next.value).act &&
      remark.test(next.value)
        ? pool.filter(
            (c) =>
              work.includes(c.category) && covers(subject(next), subject(c)),
          )
        : [];
    return about.length === 1 ? { prior: about[0] } : {};
  }
  // An original that both requests and excludes something is one open question.
  const open = best.filter((c) => c.status !== "Confirmed");
  if (best.length === 1 || open.length === best.length) {
    const related = scored
      .map((s) => s.c)
      .filter(
        (c) => c.status !== "Confirmed" && equal(subject(c), subject(next)),
      );
    return {
      prior: best[0],
      rank: scored[0].score,
      settles: best[0].status === "Confirmed" ? [] : ids(related, best[0]),
    };
  }
  return { options: best };
}

// "Drop the blog and the gallery" removes two agreed items, not one.
function expand(c: Claim, base: Claim[]): Claim[] {
  if (!removes(c)) return [c];
  const parts = c.value
    .split(/\s*,\s*(?:(?:and|or|nor)\s+)?|\s+(?:and|or|nor|&)\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 2) return [c];
  const split = parts.map((value, i) => ({
    ...c,
    id: i ? c.id + "-" + (i + 1) : c.id,
    category: "Exclusion" as const,
    value: i ? "No " + bare(value.replace(/^no\s+/i, "")) : value,
  }));
  const hits = split.map((s) => match(s, base).prior?.id);
  return hits.every(Boolean) && new Set(hits).size === hits.length
    ? split
    : [c];
}

function opposed(a: Claim, b: Claim) {
  if (dated.includes(a.category))
    return (
      slot(a) === slot(b) &&
      concrete(a) &&
      concrete(b) &&
      !relative(a) &&
      !relative(b)
    );
  if (styled(a) && styled(b))
    return (
      !apart(dressed(a, [a]), dressed(b, [b])) &&
      clashes(look(a).wanted, look(b).wanted)
    );
  if (!work.includes(a.category) || !work.includes(b.category)) return false;
  // "Deliver JPG instead of PNG. Actually PNG is fine." undoes its own swap.
  const undone = (x: Claim, y: Claim) => {
    const pair = traded(quoted(x));
    return (
      !!pair &&
      !removes(y) &&
      !traded(quoted(y)) &&
      equal(item(pair.from), subject(y))
    );
  };
  if (undone(a, b) || undone(b, a)) return true;
  const x = subject(a),
    y = subject(b);
  if (
    !removes(a) &&
    !removes(b) &&
    x.count !== undefined &&
    y.count !== undefined &&
    x.count !== y.count &&
    equal(x, y) &&
    ![a, b].some((c) => extraCopy.test(quoted(c)) || additive.test(quoted(c)))
  )
    return true;
  return (
    removes(a) !== removes(b) &&
    (removes(a) ? excludes(a.value, b.value) : excludes(b.value, a.value))
  );
}
// A message can repeat or contradict itself. Give each fact one review card.
function bundle(incoming: Claim[]) {
  const groups: { next: Claim; rivals: Claim[] }[] = [];
  const merge = (into: Claim, c: Claim) => ({
    ...into,
    evidence: [
      ...into.evidence,
      ...c.evidence.filter(
        (e) =>
          !into.evidence.some((x) => x.start === e.start && x.end === e.end),
      ),
    ],
  });
  const hurry = (c: Claim) =>
    dated.includes(c.category) &&
    c.status !== "Confirmed" &&
    /^(?:asap|soon|urgent(?:ly)?|quick(?:ly)?|fast|cheap|affordable)$/i.test(
      c.value,
    );
  const place = (c: Claim) => incoming.findIndex((x) => x.id === c.id);
  // An exact date in the same message already answers "ASAP".
  const ordered = [
    ...incoming.filter((c) => !hurry(c)),
    ...incoming.filter(hurry),
  ];
  for (const c of ordered) {
    const group = groups.find(
      (g) =>
        [g.next, ...g.rivals].some((x) => same(x, c) || same(c, x)) ||
        (hurry(c) &&
          slot(g.next) === slot(c) &&
          concrete(g.next) &&
          g.next.status === "Confirmed"),
    );
    if (group) {
      const settled = [group.next, c].find((x) => x.status === "Confirmed");
      const open = [group.next, c].find(
        (x) => x.status !== "Confirmed" && doubt.test(quoted(x)),
      );
      const { status, reason, question } = hurry(c)
        ? group.next
        : (open ?? settled ?? group.next);
      group.next = { ...merge(group.next, c), status, reason, question };
      continue;
    }
    const clash = groups.find((g) => opposed(g.next, c));
    if (clash) clash.rivals.push(c);
    else groups.push({ next: c, rivals: [] });
  }
  return groups.sort((a, b) => place(a.next) - place(b.next));
}

export function compare(
  base: Claim[],
  incoming: Claim[],
  links: Record<string, string> = {},
): Change[] {
  const changes = bundle(
    incoming
      .filter((c) => c.status !== "Missing")
      // Models often keep the full stop. It reads badly inside a question.
      .map((c) => ({
        ...c,
        value: c.value.replace(/[\s.;,]+$/, "") || c.value,
      }))
      .flatMap((c) => expand(c, base)),
  ).map(({ next, rivals }): Change => {
    const manual = next.id in links;
    const found: Match = manual
      ? { prior: base.find((c) => c.id === links[next.id]) }
      : match(next, base);
    const prior = found.prior;
    const text = quoted(next);
    // Some answers only the client can give. Hold the change until they do.
    const hold = (
      kind: Change["kind"],
      clarification: string,
      value = next.value,
    ): Change => ({
      prior,
      next: { ...next, value, reason: clarification },
      kind,
      allow: false,
      clarification,
    });

    const goods =
      !manual &&
      next.category === "Context" &&
      base.find((c) => c.evidence.some((e) => resold(e.quote, next.value)));
    if (goods && next.question)
      return { ...hold("Changed", next.question), prior: goods };

    if (rivals.length) {
      const all = [next, ...rivals];
      const list = all.map((c) => "“" + c.value + "”").join(" and ");
      const clarification = styled(next)
        ? "Your message mentions " +
          list +
          ". Which direction should " +
          (prior && !all.some((c) => same(prior, c))
            ? "replace “" + prior.value + "”?"
            : "we follow?")
        : dated.includes(next.category)
          ? "Your message gives more than one " +
            (next.category === "Budget" ? "budget" : "date") +
            ": " +
            list +
            ". Which one should we use?"
          : all.every((c) => !removes(c) && subject(c).count !== undefined)
            ? "Your message gives different numbers: " +
              list +
              ". Which one is right?"
            : rivals.length === 1 && equal(subject(next), subject(rivals[0]))
              ? "Your message both requests and rules out “" +
                phrase(removes(next) ? rivals[0] : next) +
                "”. Should it be in scope?"
              : "Your message says " +
                list +
                ". What exactly should be in scope?";
      const change = hold(
        "Conflict",
        clarification,
        all.map((c) => c.value).join(" or "),
      );
      return {
        ...change,
        next: {
          ...change.next,
          status: "Unclear",
          evidence: all.flatMap((c) => c.evidence),
        },
      };
    }

    if (styled(next)) return redesign(next, prior, base, found.settles, manual);

    const answers =
      prior?.status !== "Confirmed" && next.status === "Confirmed";
    if (
      (prior && same(prior, next) && !answers && !doubtful(prior, text)) ||
      ([next.value, text].some(
        (t) => unchanged.test(t) && !/\b(?:but|except|apart from)\b/i.test(t),
      ) &&
        !concrete(next) &&
        !doubt.test(next.value))
    )
      return { prior, next, kind: "Repeated", allow: false };

    if (next.category === "Context" && prior && work.includes(prior.category)) {
      if (!doubtful(prior, text))
        return { prior, next, kind: "Repeated", allow: false };
      return hold(
        "Uncertain",
        "You mentioned “" +
          next.value +
          "”. Should “" +
          prior.value +
          "” stay in the scope?",
      );
    }

    if (found.options)
      return hold(
        "Uncertain",
        "Does “" +
          next.value +
          "” refer to " +
          found.options.map((c) => "“" + c.value + "”").join(" or ") +
          "?",
      );

    if (
      prior?.category === "Exclusion" &&
      next.category !== "Exclusion" &&
      repairs.test(text) &&
      target(next) &&
      target(next) === target(prior)
    ) {
      const part = target(next)!;
      return hold(
        "Scope conflict",
        "The original scope excluded " +
          part +
          ". Should we now include the " +
          part +
          " fix, and what performance target should it meet?",
      );
    }

    const old = prior && provider(prior),
      choice = provider(next);
    const pair = traded(text);
    if (
      old &&
      choice &&
      old.kind === choice.kind &&
      old.name !== choice.name &&
      // "Google and email" already says both.
      !new RegExp("\\b" + old.name + "\\b", "i").test(text) &&
      !removes(next) &&
      prior.category !== "Exclusion" &&
      !pair &&
      !/\b(?:instead|replace|switch from)\b/i.test(text)
    ) {
      const label = choice.kind === "login" ? " login" : "";
      return hold(
        "Provider change",
        "Should " +
          choice.name +
          label +
          " replace " +
          old.name +
          label +
          ", or work alongside it?",
        label ? choice.name + label : next.value,
      );
    }

    // "The budget stays at…" with a different figure is a misunderstanding to
    // resolve, not a request to change the brief.
    if (
      prior?.status === "Confirmed" &&
      (dated.includes(next.category)
        ? concrete(prior) &&
          concrete(next) &&
          (agreed.test(text) ||
            // "Max $900 but the scope stays the same" keeps the scope, not $900.
            text
              .split(/,|\b(?:but|and)\b/i)
              .some((s) => /\d/.test(s) && insists.test(s)))
        : agreed.test(text))
    )
      return hold(
        "Conflict",
        "Your message treats “" +
          next.value +
          "” as already agreed, but the original says “" +
          prior.value +
          "”. Which one is right?",
      );

    const wrongWay = prior && contradicts(prior, next);
    if (wrongWay) return hold("Conflict", wrongWay);

    if (relative(next))
      return hold(
        "Uncertain",
        "“" +
          next.value +
          "” changes the budget by an amount. What is the new total?",
      );

    if (
      prior?.category === "Responsibility" &&
      next.category === "Responsibility" &&
      refuses(next) &&
      !refuses(prior)
    )
      return hold(
        "Reversal",
        "The original says “" +
          prior.value +
          "”. Who will take care of this instead?",
      );

    const out = removes(next);
    if (
      prior &&
      out &&
      next.category !== "Exclusion" &&
      item(prior.value).act === "repair"
    )
      return hold(
        "Scope conflict",
        "Should we remove this from the product, or only drop “" +
          prior.value +
          "” from the scope?",
      );

    // "No live chat on mobile" limits an agreed item. It may not remove it.
    if (
      prior &&
      out &&
      prior.category !== "Exclusion" &&
      !/\bif\b/i.test(text) &&
      !covers(subject(prior), subject(next)) &&
      !(paying.test(prior.value) && paying.test(next.value))
    )
      return hold(
        "Uncertain",
        "Does “" +
          next.value +
          "” remove “" +
          prior.value +
          "” completely, or only part of it?",
      );

    if (pair && prior?.category === "Context")
      return hold(
        "Uncertain",
        "The original describes “" +
          prior.value +
          "”. Should the project move from " +
          pair.from +
          " to " +
          pair.to +
          "?",
      );

    if (found.rank === 1 && prior)
      return hold(
        "Uncertain",
        "Should “" +
          next.value +
          "” replace “" +
          prior.value +
          "”, or be added alongside it?",
      );

    // Lift only the local parser's own doubt, once the match explains what an
    // explicit instruction refers to. A model's doubt always stands.
    const explicit =
      (next.reason === boundary || next.reason === unparsed) &&
      !tentative.test(text)
        ? { status: "Confirmed" as const, reason: "" }
        : {};
    let revised = next;
    if (
      prior &&
      prior.category !== "Exclusion" &&
      (work.includes(prior.category) ||
        (pair && prior.category === "Constraint"))
    ) {
      if (pair) {
        const at = prior.value.toLowerCase().indexOf(pair.from.toLowerCase());
        const kept = (
          prior.value.slice(0, at) + prior.value.slice(at + pair.from.length)
        )
          .toLowerCase()
          .split(/\s+/);
        // "An iOS app, not Android" should not produce "an app for iOS app".
        const words = pair.to.split(/\s+/);
        while (words.length > 1 && kept.includes(words.at(-1)!.toLowerCase()))
          words.pop();
        // "Captions in Spanish" fills the place of "English" in "English captions".
        if (kept.includes(words[0].toLowerCase()))
          while (
            words.length > 1 &&
            (kept.includes(words[0].toLowerCase()) ||
              /^(?:in|for|on|with|via|using)$/i.test(words[0]))
          )
            words.shift();
        // "MP3, not WAV" only removes WAV when MP3 is already agreed.
        const agreedAlready = base.some(
          (c) =>
            c.id !== prior.id &&
            c.status === "Confirmed" &&
            c.category !== "Exclusion" &&
            work.includes(c.category) &&
            equal(item(c.value), item(pair.to)),
        );
        revised = {
          ...next,
          ...explicit,
          category: agreedAlready ? "Exclusion" : prior.category,
          // Name both items so the revised brief reads as one requirement.
          value: agreedAlready
            ? "No " + pair.from
            : at < 0
              ? next.value
              : prior.value.slice(0, at) +
                words.join(" ") +
                prior.value.slice(at + pair.from.length),
        };
      } else if (resizes(prior, next)) {
        const size =
          /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i;
        revised = {
          ...next,
          ...explicit,
          category: prior.category,
          value: prior.value.replace(size, next.value.match(size)?.[0] ?? "$&"),
        };
      } else if (out) {
        revised = {
          ...next,
          category: "Exclusion",
          value:
            next.category === "Exclusion" || removal.test(next.value)
              ? next.value
              : "Remove " + next.value,
        };
      } else if (deferral.test(text) && release(next)) {
        const when = next.value.match(
          /\b(?:the\s+)?(?:(?:second|third|next|later|future) (?:release|phase|version)|(?:phase|version|release|v)\s*\d+)\b/i,
        )?.[0];
        if (when)
          revised = {
            ...next,
            ...explicit,
            category: prior.category,
            value: prior.value + " in " + when,
          };
      }
    }

    const uncertain =
      revised.status !== "Confirmed" ||
      tentative.test(text) ||
      reported.test(text) ||
      /\b(undecided|not confirmed|not decided|haven['’]t decided|consider|potentially|possibly|perhaps)\b/i.test(
        text,
      );
    const blocked =
      revised.category === "Context" ||
      (negative.test(text) && revised.category !== "Exclusion");
    const kind =
      next.category === "Context" && !prior
        ? "New context"
        : uncertain
          ? "Uncertain"
          : !prior
            ? revised.category === "Exclusion"
              ? "New exclusion"
              : "New request"
            : prior.status !== "Confirmed"
              ? "Clarification"
              : (prior.category === "Exclusion") !==
                  (revised.category === "Exclusion")
                ? "Reversal"
                : "Changed";
    return {
      prior,
      next: revised,
      kind,
      allow: !uncertain && !blocked,
      settles: found.settles,
    };
  });
  // "I want a vintage website" names the agreed website only to restyle it.
  return changes.filter(
    (c) =>
      !(
        (c.kind === "Repeated" ||
          (c.kind === "Clarification" &&
            !!c.prior &&
            covers(subject(c.prior), subject(c.next)))) &&
        work.includes(c.next.category) &&
        single.test(item(c.next.value).head ?? "") &&
        changes.some(
          (d) =>
            styled(d.next) &&
            c.next.evidence.every((e) =>
              d.next.evidence.some((x) => x.start <= e.end && x.end >= e.start),
            ),
        )
      ),
  );
}

// "Increase the budget to ₹1,00,000" is a cut when the original says ₹1,20,000.
function contradicts(prior: Claim, next: Claim) {
  if (prior.category !== next.category || prior.status !== "Confirmed") return;
  const text = quoted(next);
  const says = (up: RegExp, down: RegExp) =>
    up.test(text) === down.test(text) ? 0 : up.test(text) ? 1 : -1;
  let said = 0,
    moved = 0;
  if (next.category === "Budget") {
    const [a, ...more] = money(prior.value),
      [b, ...others] = money(next.value);
    if (!a || !b || more.length || others.length || relative(next)) return;
    if (a.currency && b.currency && a.currency !== b.currency) return;
    said = says(
      /\b(?:increas|rais|bump|extend)\w*\b/i,
      /\b(?:reduc|lower|cut|decreas)\w*\b/i,
    );
    moved = Math.sign(b.amount - a.amount);
  } else if (next.category === "Timeline") {
    const a = calendar(prior.value),
      b = calendar(next.value);
    if (a === undefined || b === undefined) return;
    said = says(
      /\b(?:postpon|delay|push(?:ed|ing)? (?:it |the \w+ |this )?back|extend|later)\w*\b/i,
      /\b(?:earlier|sooner|forward|mov(?:e|ed|ing) (?:it |the \w+ )?up|bring (?:it |the \w+ )?(?:up|in))\b/i,
    );
    moved = Math.sign(b - a);
  }
  if (!said || !moved || said === moved) return;
  const [more, less] =
    next.category === "Budget"
      ? ["a higher budget", "a lower budget"]
      : ["a later date", "an earlier date"];
  return (
    "You asked for " +
    (said > 0 ? more : less) +
    ", but “" +
    next.value +
    "” is " +
    (moved > 0 ? more : less) +
    " than the original “" +
    prior.value +
    "”. Which one is right?"
  );
}

// Compare visual directions. Ask only what the message leaves open.
function redesign(
  next: Claim,
  linked: Claim | undefined,
  base: Claim[],
  others: string[] = [],
  manual = false,
): Change {
  const text = quoted(next);
  const { wanted, rejected, open } = look(next);
  const target = dressed(next, [next]);
  const known = [
    ...(linked ? [linked] : []),
    ...base.filter((c) => others.includes(c.id)),
  ];
  const old = [...new Set(known.flatMap((c) => look(c).wanted))];
  const ask = (
    kind: Change["kind"],
    clarification: string,
    prior = linked,
  ): Change => ({
    prior,
    next: { ...next, reason: clarification },
    kind,
    allow: false,
    clarification,
  });
  const fresh = wanted.filter((w) => !old.includes(w));
  const dropped = shared(old, rejected);
  const unsure =
    tentative.test(text.replace(/\?/g, "")) ||
    doubt.test(text) ||
    reported.test(text);

  if (next.reason === goods && !manual)
    return shared(old, wanted).length === wanted.length
      ? { prior: linked, next, kind: "Repeated", allow: false }
      : ask(
          "Uncertain",
          "Does " +
            names(wanted) +
            " describe the design you want, or what you sell?",
        );
  if (open)
    return ask(
      linked && !fresh.length
        ? "Uncertain"
        : linked
          ? "Design change"
          : "Uncertain",
      "You mention " +
        names(wanted, "or") +
        ". Which direction should we follow?",
    );
  if (!linked || !look(linked).hits.length) {
    const what = wanted.length ? wanted : rejected;
    return ask(
      "Uncertain",
      !wanted.length
        ? "You don’t want a " +
            names(what, "or") +
            " look. Which style should we follow instead?"
        : "Which references show the " +
            names(what) +
            " direction you want" +
            (target
              ? " for the " + (target === "product" ? "website" : target)
              : "") +
            "?",
    );
  }
  if (!wanted.length) {
    if (dropped.length)
      return ask(
        "Reversal",
        old.length > dropped.length
          ? "Should we drop " +
              names(dropped) +
              " and keep " +
              names(old.filter((w) => !dropped.includes(w))) +
              "?"
          : "You no longer want a " +
              names(dropped) +
              " direction. Which style should we follow instead?",
      );
    // "Not vintage" agrees with a modern brief.
    return clashes(old, rejected) ||
      shared(look(linked).rejected, rejected).length
      ? { prior: linked, next, kind: "Repeated", allow: false }
      : ask(
          "Uncertain",
          "You don’t want a " +
            names(rejected, "or") +
            " look. Does that change the " +
            names(old) +
            " direction?",
        );
  }
  if (!fresh.length && !dropped.length) {
    if (unsure)
      return ask(
        "Uncertain",
        "You seem unsure about the " +
          names(wanted) +
          " direction. Should we keep it or choose another?",
      );
    // The original named two directions and the client has now picked one.
    const left = old.filter((w) => !wanted.includes(w));
    return clashes(left, wanted)
      ? ask(
          "Clarification",
          "Should we follow " +
            names(wanted) +
            " only and drop " +
            names(left) +
            "?",
        )
      : { prior: linked, next, kind: "Repeated", allow: false };
  }
  if (unsure)
    return ask(
      "Design change",
      (reported.test(text) ? "Someone suggested " : "You mention ") +
        names(fresh.length ? fresh : wanted) +
        " without deciding. Should it replace " +
        names(dropped.length ? dropped : old) +
        ", or should we keep the original direction?",
    );
  // "Vintage instead of modern" already answers whether to replace or combine.
  if (dropped.length)
    return {
      prior: linked,
      next,
      kind: "Design change",
      allow: true,
      settles: known
        .filter(
          (c) =>
            c !== linked &&
            c.category === "Design" &&
            (look(c).wanted.every((w) => rejected.includes(w)) ||
              look(c).wanted.some((w) => wanted.includes(w))),
        )
        .map((c) => c.id),
    };
  if (
    shared(old, wanted).length ||
    (wanted.length > 1 && clashes(wanted, wanted))
  )
    return ask(
      "Design change",
      "You ask for both " +
        names(wanted) +
        ". Which should lead, and where should the other appear?",
    );
  return ask(
    "Design change",
    "Should the " +
      listed(wanted) +
      " look replace the " +
      listed(old) +
      " direction, or should we combine both styles?",
  );
}
// Asking "can you add a blog?" restates an agreed blog. "Do we need it?" does not.
function doubtful(prior: Claim, text: string) {
  return (
    prior.status === "Confirmed" &&
    (doubt.test(text) ||
      reported.test(text) ||
      // "The dashboard is fine" questions an agreed repair.
      (item(prior.value).act === "repair" &&
        /\b(?:is|are|looks?|seems?|works?|working)\b.*\b(?:fine|okay|ok|good|great|now|fixed)\b/i.test(
          text,
        )))
  );
}

// Quote the item being discussed, without the conversation around it.
function phrase(c: Claim) {
  const s = c.value
    .replace(reported, "")
    .trim()
    .replace(
      /^(?:(?:hey|hi|so|also|and|or|please|maybe|perhaps|possibly|probably|actually|again|then|yes)[,\s]+|(?:can|could|would|will|should|do|might) (?:you|we|i)\s+(?:really\s+|still\s+)?|(?:we|i|you)\s+(?:should|could|can|might|may|want|need)\s+(?:to\s+)?|we changed our minds? (?:about|on)\s+|(?:i['’]?m|i am|we['’]?re|we are)\s+(?:thinking (?:about|of)|considering)\s+|(?:what|how) about\s+|it (?:would|might) be (?:nice|good|great) to\s+|if\s+[^,]*,\s*|also\s+|(?:add|adding|include|including|keep|keeping|have|having|get|need|implement|implementing|remove|removing|drop|dropping|skip|no)\s+)+/i,
      "",
    )
    .replace(/[\s?.!,]+$/, "")
    .replace(
      /,\s*(?:please\s+)?(?:add|include|drop|remove|skip)\s+(?:it|them|that|this)$/i,
      "",
    )
    .replace(
      /\s+(?:is|are)\s+(?:still\s+)?(?:a must|needed|required|essential|important|fine|ok(?:ay)?|enough)$/i,
      "",
    )
    .replace(
      /(?:[\s,]+(?:later|as well|too|shayad|maybe|perhaps|anymore|bhi|chahiye|if (?:needed|possible|necessary)|would be (?:nice|great|good|cool|helpful|lovely)))+$/i,
      "",
    );
  return s || c.value;
}

function lowers({ prior, next }: Change) {
  if (prior?.category !== "Budget" || next.category !== "Budget") return false;
  const [a, ...more] = money(prior.value),
    [b, ...others] = money(next.value);
  return (
    !!a &&
    !!b &&
    !more.length &&
    !others.length &&
    (!a.currency || !b.currency || a.currency === b.currency) &&
    b.amount < a.amount
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const generic = /^Could you clarify “/;
// Ask one answerable question, specific to what is unresolved.
function question({ prior, next, clarification }: Change) {
  if (clarification) return clarification;
  if (next.category === "Context" && next.question) return next.question;
  if (dated.includes(next.category)) {
    const what =
      next.category === "Budget"
        ? "total budget"
        : "exact date, with the year,";
    if (next.status !== "Confirmed" && !concrete(next))
      return prior
        ? "You mentioned “" +
            next.value +
            "”. What " +
            what +
            " should replace “" +
            prior.value +
            "”, if any?"
        : "You mentioned “" +
            next.value +
            "”. What " +
            what +
            " should we plan for?";
    if (prior && same(prior, next))
      return (
        "You mentioned “" +
        quoted(next) +
        "”. Should we still plan for “" +
        prior.value +
        "”?"
      );
    if (next.status !== "Confirmed" && several(next))
      return (
        "“" +
        next.value +
        "” gives more than one " +
        (next.category === "Budget" ? "amount" : "date") +
        ". Which one should we use?"
      );
    if (next.category === "Timeline" && calendar(next.value) === undefined)
      return (
        "Which exact date, including the year, does “" +
        next.value +
        "” mean" +
        (prior ? ", and does it replace “" + prior.value + "”?" : "?")
      );
    return prior
      ? "Should “" + next.value + "” replace “" + prior.value + "”?"
      : "Can you confirm “" + next.value + "”?";
  }
  const out = removes(next);
  if (prior) {
    if (prior.category === "Exclusion" && out)
      return (
        "You mentioned “" +
        next.value +
        "”. Should “" +
        prior.value +
        "” still apply?"
      );
    if (prior.category === "Exclusion" && !out)
      return (
        "The original scope says “" +
        prior.value +
        "”. Your message mentions “" +
        phrase(next) +
        "”. Should we now include it?"
      );
    if (prior.category !== "Exclusion" && out)
      return "Should we take “" + prior.value + "” out of the scope?";
    if (prior.category === "Responsibility")
      return (
        "The original says “" +
        prior.value +
        "”. Should someone else take this on?"
      );
    if (same(prior, next))
      return "Should “" + prior.value + "” stay in the scope?";
    if (
      next.status !== "Confirmed" &&
      !item(next.value).act &&
      remark.test(next.value)
    )
      return (
        "You mentioned “" +
        next.value +
        "”. Should “" +
        prior.value +
        "” stay in the scope?"
      );
    return (
      "Should “" +
      next.value +
      "” replace “" +
      prior.value +
      "”, or should we keep the original scope?"
    );
  }
  if (
    !item(next.value).terms.size &&
    /\b(?:it|them|that|this)\b/i.test(next.value)
  )
    return "What does “" + next.value + "” refer to?";
  if (out) return "Can you confirm “" + next.value + "”?";
  if (next.question && !generic.test(next.question)) return next.question;
  if (reference.test(next.value))
    return (
      "Which parts of the reference in “" + next.value + "” should we follow?"
    );
  if (
    /\b(?:a few|some|several|a couple of|more|extra)\b[^.]*\w+s\b/i.test(
      next.value,
    ) &&
    !/\d/.test(next.value)
  )
    return (
      "“" + phrase(next) + "”: how many, and what should each one contain?"
    );
  if (/\b(?:is|are|was|were|seems?)\b|['’]s\b/i.test(next.value))
    return "What should we do about “" + next.value + "”?";
  if (
    ["Feature", "Deliverable"].includes(next.category) ||
    tentative.test(next.value.replace(/\?/g, ""))
  )
    return "Should we include “" + phrase(next) + "” in this release?";
  if (next.status === "Confirmed")
    return "Can you confirm “" + next.value + "”?";
  return "What should change, specifically, for “" + phrase(next) + "”?";
}

export function preview(
  base: Claim[],
  changes: Change[],
  choices: Record<string, Choice>,
) {
  const proposed = changes.filter(
    (c) => c.allow && choices[c.next.id] === "propose",
  );
  // Approving "vintage" restyles "Modern website". It must not remove it.
  const restyled = proposed.filter((c) => styled(c.next));
  const redressed = (c: Claim) => {
    if (!["Deliverable", "Feature"].includes(c.category)) return c;
    let value = c.value;
    for (const { next } of restyled) {
      const { wanted, rejected } = look(next);
      if (apart(dressed(c, base), dressed(next, [next]))) continue;
      for (const h of directions(value).hits.toReversed())
        if (rejected.includes(h.word))
          value =
            value.slice(0, h.index) +
            (h.index ? wanted.join(" and ") : capital(wanted.join(" and "))) +
            value.slice(h.index + h.text.length);
    }
    return value === c.value ? c : { ...c, value };
  };
  const replaced = new Set(
    proposed.flatMap((c) => [
      ...(styled(c.next) && c.prior?.category !== "Design"
        ? []
        : [c.prior?.id]),
      ...(c.settles ?? []),
    ]),
  );
  const keep = changes.filter(
    (c) => choices[c.next.id] === "keep" && c.kind !== "Repeated",
  );
  const ask = changes.filter((c) => choices[c.next.id] === "ask");
  const pending = changes.filter(
    (c) => c.kind !== "Repeated" && !choices[c.next.id],
  );
  const added = proposed.map((c) => ({ ...c.next, id: "F" + c.next.id }));
  // Put each replacement where the original finding was.
  const placed = new Set<Claim>();
  const claims = base
    .flatMap((c) => {
      if (!replaced.has(c.id)) return [redressed(c)];
      const swaps = added.filter((_, i) => proposed[i].prior?.id === c.id);
      swaps.forEach((d) => placed.add(d));
      return swaps;
    })
    .filter(
      (c) =>
        !(
          c.status === "Missing" &&
          ["Budget", "Timeline"].includes(c.category) &&
          added.some((d) => d.category === c.category)
        ),
    );
  claims.push(...added.filter((c) => !placed.has(c)));
  const before = tasks(base),
    after = tasks(claims);
  const removed = before.filter((c) => replaced.has(c.id));
  const questions = [...new Set(ask.map(question))];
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
  const extra = proposed.some(
    (c) =>
      ["Feature", "Deliverable"].includes(c.next.category) &&
      c.kind !== "Clarification",
  );
  const grows = proposed.some(
    (c) =>
      ["Feature", "Deliverable"].includes(c.next.category) &&
      ["New request", "Reversal", "Changed"].includes(c.kind) &&
      !traded(quoted(c.next)) &&
      !deferral.test(quoted(c.next)),
  );
  // State the squeeze the client created. Never estimate its cost or effort.
  const squeeze = [
    proposed.some((c) => lowers(c)) ? "a smaller budget" : "",
    proposed.some((c) => shift(c)?.endsWith("earlier"))
      ? "an earlier date"
      : "",
  ].filter(Boolean);
  if (extra && squeeze.length)
    questions.push(
      "The update changes the work and asks for " +
        squeeze.join(" and ") +
        ". Which should we protect first: scope, budget or date?",
    );
  else if (
    grows &&
    base.some((c) => c.category === "Budget" || c.category === "Timeline")
  )
    questions.push(
      "If the extra work affects cost or timing, which priorities should we preserve?",
    );
  // Tell the client which points were already agreed instead of ignoring them.
  const settled = changes.filter((c) => c.kind === "Repeated" && c.prior);
  const bullets = (s: string[]) => s.map((x) => "- " + x).join("\n");
  const active = changes.some((c) => c.kind !== "Repeated");
  const reply = [
    active
      ? "Thanks for the update. Here’s my understanding before we change the scope."
      : "Thanks for the update. It matches the original scope, so nothing changes.",
    settled.length
      ? "Already covered, no change needed\n" +
        bullets([...new Set(settled.map((c) => c.prior!.value))])
      : "",
    proposed.length
      ? "Proposed changes for your approval\n" +
        bullets(
          proposed.map((c) =>
            c.prior && c.kind === "Clarification"
              ? c.next.value +
                " (settles " +
                [
                  ...new Set(
                    [
                      c.prior,
                      ...base.filter((b) => c.settles?.includes(b.id)),
                    ].map((b) => "“" + b.value + "”"),
                  ),
                ].join(" or ") +
                ")"
              : c.prior &&
                  c.prior.category !== "Exclusion" &&
                  c.next.category === "Exclusion"
                ? "Remove from the scope: " + c.prior.value
                : c.prior
                  ? (styled(c.next) ? "Design direction: " : "") +
                    c.prior.value +
                    " → " +
                    c.next.value
                  : c.next.value,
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
    active
      ? "Please confirm before I revise the brief."
      : "Let me know if you meant something different.",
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
