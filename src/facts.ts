import type { Claim } from "./types";
import { reported } from "./extract";
import { decimalDigits } from "./understand/multilingual";

// Scope Replay compares what two findings say, not how they are worded.
// These helpers reduce amounts, dates and work items to comparable facts.
export const quoted = (c: Claim) => c.evidence.map((e) => e.quote).join(" ");

const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const monthName =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
type Day = { day: number; month: number; year?: number };
const dayFirst = new RegExp(
  String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?${monthName}\b(?:,?\s+(\d{4})\b)?`,
  "gi",
);
const monthFirst = new RegExp(
  String.raw`\b${monthName}\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*\d)(?:,?\s+(\d{4})\b)?`,
  "gi",
);
// Read every named-month or ISO date. Numeric day/month order is ambiguous.
export function days(s: string): Day[] {
  const month = (m: string) => months.indexOf(m.toLowerCase().slice(0, 3));
  const found: Day[] = [];
  let rest = decimalDigits(s).replace(
    /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g,
    (_, y, m, d) => {
      found.push({ day: +d, month: m - 1, year: +y });
      return " ";
    },
  );
  rest = rest.replace(dayFirst, (_, d, m, y) => {
    found.push({ day: +d, month: month(m), year: y ? +y : undefined });
    return " ";
  });
  rest.replace(monthFirst, (_, m, d, y) => {
    found.push({ day: +d, month: month(m), year: y ? +y : undefined });
    return " ";
  });
  return found;
}
// Only an explicit year and a real calendar day can be placed on a timeline.
export function calendar(s: string) {
  const found = days(s);
  if (found.length !== 1 || found[0].year === undefined) return;
  const { day, month, year } = found[0];
  const d = new Date(Date.UTC(year, month, day));
  if (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month &&
    d.getUTCDate() === day
  )
    return d.getTime();
}

export const scale: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  lakh: 1e5,
  crore: 1e7,
  million: 1e6,
};
const currency = (s = "") =>
  /₹|inr|rs|rupee|रुपये|रुपए|रुपयांचा|rupaye/i.test(s)
    ? "INR"
    : /\$|usd|dollar/i.test(s)
      ? "USD"
      : /€|eur/i.test(s)
        ? "EUR"
        : /£|gbp|pound/i.test(s)
          ? "GBP"
          : undefined;
export function money(s: string) {
  return [
    ...decimalDigits(s).matchAll(
      /([₹$€£]|\b(?:INR|USD|EUR|GBP|Rs\.?))?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|crore|million)?s?\b(?!\s*(?:%|days?|weeks?|months?|pages?|hours?))\s*(rupees|dollars|euros|pounds|INR|USD|EUR|GBP|रुपये|रुपए|रुपयांचा|rupaye)?/gi,
    ),
  ].map((m) => ({
    amount:
      Number(m[2].replaceAll(",", "")) * (scale[m[3]?.toLowerCase()] ?? 1),
    currency: currency(m[1]) ?? currency(m[4]),
  }));
}
// "₹500 per month" and "₹500 deposit" are not the same promise as "₹500".
export const terms = (s: string) =>
  [
    ...s
      .toLowerCase()
      .matchAll(
        /\b(?:per [a-z]+|hourly|weekly|monthly|yearly|annual|each|deposit|advance|at least|minimum|before tax|(?:plus|excluding|including) (?:gst|tax|vat))\b/g,
      ),
  ]
    .map((m) => m[0])
    .sort()
    .join();

// Which releases a text names: "1", "2", "3" or "later".
const releaseNames: Record<string, string> = {
  one: "1",
  first: "1",
  initial: "1",
  mvp: "1",
  two: "2",
  second: "2",
  three: "3",
  third: "3",
  next: "later",
  later: "later",
  future: "later",
};
export function releases(s: string) {
  const found = [
    ...decimalDigits(s)
      .toLowerCase()
      .matchAll(
        /\b(first|second|third|initial|next|later|future) (?:release|phase|version|stage)\b|\b(?:phase|version|release|stage|v)[\s-]*(\d+|one|two|three)\b|\b(mvp)\b/g,
      ),
  ].map((m) => m[1] ?? m[2] ?? m[3]);
  const native = [
    ...s.matchAll(
      /(पहल|पहिल|दूसर|दुसर|तीसर|तिसर)\S*\s+(?:रिली|टप्प|चरण|फेज|phase|release)/giu,
    ),
  ].map((m) => (/^प/.test(m[1]) ? "1" : /^द/.test(m[1]) ? "2" : "3"));
  return [...new Set([...found.map((n) => releaseNames[n] ?? n), ...native])];
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Whether a finding names a date or amount that another one could contradict.
export const concrete = (c: Claim) =>
  c.category === "Timeline"
    ? days(c.value).length > 0
    : c.category === "Budget" && money(c.value).length > 0;

const milestone =
  /\b(?:prototype|draft|beta|mvp|(?:phase|milestone) \d+|deposit|advance)\b/;
export const slot = (c: Claim) =>
  c.category + ":" + (c.value.toLowerCase().match(milestone)?.[0] ?? "main");

export function sameTerm(a: Claim, b: Claim) {
  if (a.category === "Budget") {
    const x = money(a.value),
      y = money(b.value);
    if (!x.length || !y.length) return plain(a.value) === plain(b.value);
    return (
      x.length === y.length &&
      terms(a.value) === terms(b.value) &&
      x.every(
        (m, i) =>
          m.amount === y[i].amount &&
          (!m.currency || !y[i].currency || m.currency === y[i].currency),
      )
    );
  }
  const x = days(a.value),
    y = days(b.value);
  const opens = (c: Claim) =>
    /\b(?:after|from|not before|no earlier than|start(?:ing|s)?)\b/i.test(
      c.value,
    );
  if (!x.length || !y.length) return plain(a.value) === plain(b.value);
  return (
    x.length === y.length &&
    opens(a) === opens(b) &&
    x.every(
      (d, i) =>
        d.day === y[i].day &&
        d.month === y[i].month &&
        (!d.year || !y[i].year || d.year === y[i].year),
    )
  );
}

const numbers =
  "zero one two three four five six seven eight nine ten eleven twelve".split(
    " ",
  );
const ignored =
  /^(?:the|a|an|and|or|but|for|are|is|be|been|was|to|of|in|on|at|it|its|i|m|s|t|d|ll|ve|re|me|we|us|as|by|do|does|did|so|if|up|our|your|my|you|they|he|she|their|his|her|with|from|will|provide|add|adding|need|needs|needed|would|please|including|include|includes|including|should|maybe|might|may|could|can|cannot|first|initial|second|third|release|phase|version|now|no|not|nahi|bhi|chahiye|shayad|karo|without|must|have|having|use|only|online|build|building|create|make|implement|integrate|integration|separate|later|soon|new|confirmed|client|developer|want|wants|don|won|doesn|isn|remove|removing|drop|dropping|scrap|cut|delete|skip|exclude|cancel|ditch|postpone|defer|move|push|keep|that|this|these|those|scope|into|instead|also|enable|just|still|really|actually|sorry|again|anymore|longer|required|necessary|unnecessary|like|get|put|set|go|going|think|thinking|thinks|about|consider|considering|perhaps|possibly|probably|potentially|optional|definitely|what|how|there|any|all|some|more|another|additional|extra|too|well|alongside|yes|thanks|hey|deliver|delivery|worth|decided|undecided|sure|forget|replace|deliverable|fine|okay|good|great|nice|important|essential|crucial|priority|though|however|said|mentioned|through|before|unsure|whether|either|whichever|wait|yet|fixed|broken|working|works|work|enough|plenty|sufficient|already|perfect|right|correct)$/;
const generic =
  /^(?:form|page|section|feature|functionality|system|module|option|screen|support|gateway|tool|button|file)$/;
function word(t: string) {
  if (t.length > 6 && /[^aeiou]ing$/.test(t)) t = t.slice(0, -3);
  if (t.length > 4 && t.endsWith("ies")) return t.slice(0, -3) + "y";
  return t.length > 3 && /[^sui]s$/.test(t) ? t.slice(0, -1) : t;
}
export type Item = {
  terms: Set<string>;
  head?: string;
  count?: number;
  act?: "build" | "repair";
};
// Reduce a request to its nouns. The head noun separates a contact form from an
// ordering form's page, and Google login from Google analytics.
export function item(text: string): Item {
  const s = text
    .toLowerCase()
    .replace(reported, " ")
    // "Do not change the database" rules out any work on the database.
    .replace(
      /\b(?:change|modify|touch|alter|migrate|update|edit|upgrade|revise|improve)\s+(?=(?:the|our|my|your|any|an?)\b)/g,
      " ",
    )
    .replace(/\b(?:payments?|pay online)\b/g, "payment")
    .replace(/\b(?:log|sign)(?:ging|ing)?[- ]?(?:in|on)\b/g, "login")
    .replace(/\b(?:sign(?:ing)?[- ]?up|registration)\b/g, "signup")
    .replace(/\b(?:web ?site|webite|site)s?\b/g, "website")
    .replace(/\bapplication\b/g, "app")
    // "No forms on the website" rules out forms, wherever they appear.
    .replace(/(?<=\w\s)(?:on|in) (?:the|my|our|this) (?:website|app)\b/g, " ")
    .replace(/\b(?:slow(?:[- ]loading)?|loading)\b/g, "slow")
    .replace(/\b(?:pictures?|images?|pics?)\b/g, "photo");
  const act = /\b(?:fix|repair|speed up|optimi[sz]e|debug)\b/.test(s)
    ? "repair"
    : /\b(?:add|build|create|include|implement|new|need|make|develop)\b/.test(s)
      ? "build"
      : undefined;
  let count: number | undefined;
  const content = (part: string) =>
    (part.match(/[\p{L}\p{N}]+/gu) ?? []).flatMap((t) => {
      const n = numbers.indexOf(t);
      if (n >= 0 || /^\d+$/.test(t)) {
        count ??= n >= 0 ? n : Number(t);
        return [];
      }
      if (ignored.test(t) || /^(?:fix|repair|design|v\d+)$/.test(t)) return [];
      return [word(t)];
    });
  const [noun, ...tail] = s
    .replace(/\b(?:phase|version|release|v)\s*(?:\d+|one|two|three)\b/g, " ")
    .split(/\b(?:for|in|on|with|to|from|of|by|at|using|via|so|that)\b/);
  const front = content(noun);
  const back = tail.flatMap(content);
  return {
    terms: new Set([...front, ...back]),
    // The head is what the phrase names: "print-ready PDF files" are PDFs.
    head:
      front.findLast((t) => !generic.test(t)) ??
      front.at(-1) ??
      back.findLast((t) => !generic.test(t)) ??
      back.at(-1),
    count,
    act,
  };
}
const within = (a: Set<string>, b: Set<string>) =>
  a.size > 0 && [...a].every((t) => b.has(t));
// "Signup form" and "signup" name one thing. "Contact form" and "contact page" do not.
function core(a: Set<string>, b: Set<string>) {
  const some = (s: Set<string>) => [...s].some((t) => generic.test(t));
  if (some(a) === some(b)) return [a, b];
  return [a, b].map((s) => {
    const left = [...s].filter((t) => !generic.test(t));
    return left.length ? new Set(left) : s;
  });
}
export function equal(x: Item, y: Item) {
  const [a, b] = core(x.terms, y.terms);
  return within(a, b) && within(b, a);
}
// Every noun in the narrower request also appears in the broader one.
export function covers(broad: Item, narrow: Item) {
  const [a, b] = core(broad.terms, narrow.terms);
  return within(b, a);
}

// One finding replaces another only when the client names both sides.
export function swap(text: string): { from: string; to: string } | undefined {
  const s = text.trim().replace(/[.!,;]+$/, "");
  const lead =
    /^(?:(?:please|actually|sorry|ok(?:ay)?|so|let['’]?s|we|i|want|need|to|can|could|you)[\s,]+)*/i;
  const named =
    s.match(/\breplace\s+(.+?)\s+(?:with|by)\s+(.+)$/i) ??
    s.match(/\bswap(?:\s+out)?\s+(.+?)\s+(?:for|with)\s+(.+)$/i) ??
    s.match(/\b(?:switch|change|move)\s+from\s+(.+?)\s+to\s+(.+)$/i);
  if (named) return { from: bare(named[1]), to: bare(named[2]) };
  // "We never wanted Android, it should be iOS" corrects the original.
  const wrong = s.match(
    /\b(?:never|did(?:n['’]t| not)|do(?:n['’]t| not))\s+(?:want(?:ed)?|ask(?:ed)? for|need(?:ed)?|mean|meant)\s+(.+?)[,;]?\s+(?:(?:but|instead)\s+)?(?:(?:it|that|this)\s+(?:should|must|has to|needs to)\s+be|(?:i|we)\s+(?:want(?:ed)?|need(?:ed)?|asked for|meant?)|make it|use)\s+(.+)$/i,
  );
  if (wrong) return { from: bare(wrong[1]), to: bare(wrong[2]) };
  const other =
    s.match(/^(.+?),?\s+(?:instead of|rather than|in place of)\s+(.+)$/i) ??
    // Require a contrast. "Wishlist not needed" is an exclusion.
    s.match(
      /^(.+?)(?:,\s*(?:(?:and|but)\s+)?|\s+(?:and|but)\s+)not\s+(?!(?:needed|required|necessary|sure|yet|only|just|now|later)\b)([\p{L}][^,]*)$/iu,
    );
  // "It is not…" and "do not…" are ordinary negation, not a substitution.
  if (
    !other ||
    /(?:['’](?:s|re|m)|\b(?:is|are|was|were|be|does|do|did|am|will|would|should|could|can|may|might|must|has|have|had|sure|if|or|why|rather))$/i.test(
      other[1],
    )
  )
    return;
  const [, given, from] = other;
  const object = given
    .replace(lead, "")
    .replace(
      /^(?:build|make|create|design|deliver|use|add|include|do|go with|have|implement|develop|provide|support|integrate)\s+(?:(?:it|this|that)\s+)?/i,
      "",
    )
    .replace(/^(?:for|in|on|with|as|to|only)\s+/i, "")
    .replace(/\s+(?:is|are)\s+(?:needed|required|enough|fine|ok(?:ay)?)$/i, "");
  return { from: bare(from), to: bare(object) };
}
export const bare = (s: string) =>
  s
    .trim()
    .replace(/^(?:an?|the|our|my|your|some)\s+/i, "")
    .trim();

// Whether an excluded item is the requested one, rather than a neighbour that
// shares a word. "No blog comments" does not rule out the blog.
export function excludes(exclusion: string, request: string) {
  const out = item(exclusion),
    want = item(request);
  return (
    covers(want, out) ||
    (covers(out, want) && [out.head, [...out.terms].at(-1)].includes(want.head))
  );
}

export const several = (c: Claim) =>
  c.category === "Timeline"
    ? days(c.value).length > 1
    : c.category === "Budget" && money(c.value).length > 1;

// What a client says they sell, such as "wooden dolls". Selling does not by
// itself ask for an online store.
const beyond =
  /^(?:that|which|who|i|we|it|them|on|in|at|to|for|from|with|through|via|by|of|and|or|so|because|but|online|here|there|now|made|products?|things?|items?|stuff)$/i;
export function wares(text: string) {
  const m = text.match(
    /\bsell(?:s|ing)?\s+(?:(?:my|our|some|the|these|own)\s+)*(\p{L}[\p{L}-]*(?:[^\S\n]+\p{L}[\p{L}-]*){0,4})/iu,
  );
  if (!m) return;
  const words = m[1].split(/\s+/);
  const end = words.findIndex((w) => beyond.test(w));
  const kept = end < 0 ? words : words.slice(0, end);
  if (!kept.length) return;
  const phrase = kept.join(" ");
  return {
    phrase,
    noun: kept.at(-1)!.toLowerCase(),
    traits: kept.slice(0, -1).map((w) => w.toLowerCase()),
    end: text.indexOf(m[1], m.index) + phrase.length,
  };
}
// "Wooden dolls" and "steel dolls" differ. "Handmade wooden dolls" may not.
export function resold(before: string, after: string) {
  const a = wares(before),
    b = wares(after);
  return (
    !!a &&
    !!b &&
    a.noun === b.noun &&
    a.traits.some((t) => !b.traits.includes(t)) &&
    b.traits.some((t) => !a.traits.includes(t))
  );
}
