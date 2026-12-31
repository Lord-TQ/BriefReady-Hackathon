import type { Claim } from "../types";
import { negative, span, tentative } from "../extract";
import { days, item, money, releases, scale, terms } from "../facts";
import { vocabulary } from "../understand/features";
import { mixedClaims, multilingualMarker } from "../understand/languages";
import {
  decimalDigits,
  nativeNegative,
  purchaseWords,
} from "../understand/multilingual";

// Whether the client's words back up what a finding says. A quote can be exact
// and still be about something else, so exact quoting is never enough.
export type Problem = { status: "failed" | "human_review"; reason: string };
const failed = (reason: string): Problem => ({ status: "failed", reason });
const review = (reason: string): Problem => ({
  status: "human_review",
  reason,
});

const units =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const numeral = [...units, ...tens, "hundred", ...Object.keys(scale).slice(1)];
const spoken = new RegExp(
  `(?<![\\d][\\d,.]*\\s*)\\b(?:${numeral.join("|")})(?:[\\s-]+(?:and\\s+)?(?:${numeral.join("|")}))*\\b`,
  "gi",
);
// "Twenty-five thousand" becomes 25000.
const written = (text: string) =>
  text.replace(spoken, (words) => {
    let total = 0,
      part = 0;
    for (const w of words.toLowerCase().split(/[\s-]+/)) {
      if (units.includes(w)) part += units.indexOf(w);
      else if (tens.includes(w)) part += (tens.indexOf(w) + 2) * 10;
      else if (w === "hundred") part = (part || 1) * 100;
      else if (scale[w]) {
        total += (part || 1) * scale[w];
        part = 0;
      }
    }
    return String(total + part);
  });
// Long runs of digits or spaces carry no meaning and make patterns crawl.
export const tidy = (text: string) =>
  decimalDigits(text)
    .replace(/\s+/g, " ")
    .replace(/[\d.,]{40,}/g, (run) => run.slice(0, 40) + " ");
const longest = 6000;
const amount = String.raw`(\d[\d,]*(?:\.\d+)?)(?:\s*(k|thousand|lakh|crore|million)s?(?!\p{L}))?`;
const read = (digits: string, by = "") =>
  Number(digits.replaceAll(",", "")) * (scale[by.toLowerCase()] ?? 1);

// Numbers the finding states. "OAuth2" and "v2" are names, not amounts.
function claimed(value: string) {
  const text = tidy(value);
  const found = [
    ...written(text).matchAll(new RegExp("(?<![\\p{L}\\d.,])" + amount, "giu")),
  ].map((m) => read(m[1], m[2]));
  // "One" is often a pronoun.
  return new Set(found.filter((n) => n !== 1 || /(?<![\d.,])0?1\b/.test(text)));
}
// Numbers a quote can support, in any form it might write them.
function supported(quote: string) {
  const text = written(tidy(quote));
  const found = new Set(
    [...text.matchAll(new RegExp(amount, "giu"))].map((m) => read(m[1], m[2])),
  );
  for (const m of money(text)) found.add(m.amount);
  // 30.01.2027 and 30/1/27.
  for (const [date] of text.matchAll(/\b\d{1,4}[./-]\d{1,2}[./-]\d{1,4}\b/g)) {
    const parts = date.split(/[./-]/).map(Number);
    parts.forEach((n) => found.add(n));
    if (parts[2] < 100) found.add(2000 + parts[2]);
  }
  for (const [n] of text.matchAll(/\b\d{1,3}(?:\.\d{3})+\b/g))
    found.add(Number(n.replaceAll(".", "")));
  for (const n of releases(text)) if (n !== "later") found.add(Number(n));
  "first second third fourth fifth sixth seventh eighth ninth tenth"
    .split(" ")
    .forEach((word, i) => {
      if (new RegExp("\\b" + word + "\\b", "i").test(text)) found.add(i + 1);
    });
  return found;
}
const measure =
  /(\d[\d,]*(?:\.\d+)?)[\s-]*(day|week|month|year|hour|minute|min|second|sec|ms|page|user|visitor|customer|product|item|photo|image|video|article|post|logo|screen|percent|%|kb|mb|gb|px|km|kg)s?(?!\p{L})/giu;
const measures = (text: string) =>
  [...written(tidy(text)).matchAll(measure)].map((m) => ({
    n: read(m[1]),
    unit: m[2].toLowerCase(),
  }));

const codes: [RegExp, string][] = [
  [/\b(?:AUD|AU\$|A\$)/gi, "AUD"],
  [/\b(?:CAD|CA\$|C\$)/gi, "CAD"],
  [/\b(?:SGD|S\$)/gi, "SGD"],
  [/\bUS\$/gi, "USD"],
  [/₹|\b(?:INR|Rs\.?(?=\s|\d|$)|rupees?|rupaye)|रुपय|रुपए|रुपये/gi, "INR"],
  [/\$|\b(?:USD|dollars?|bucks)\b/gi, "USD"],
  [/€|\b(?:EUR|euros?)\b/gi, "EUR"],
  [/£|\b(?:GBP|quid)\b/gi, "GBP"],
  [/¥|\b(?:JPY|yen)\b/gi, "JPY"],
  [/\b(?:AED|dirhams?)\b/gi, "AED"],
];
export function currencies(text: string) {
  const found = new Set<string>();
  for (const [name, code] of codes)
    text = text.replace(name, () => (found.add(code), " "));
  for (const { currency } of money(text)) if (currency) found.add(currency);
  return found;
}

const names =
  /\b(?:stripe|razorpay|paypal|paytm|phonepe|google|facebook|instagram|whatsapp|outlook|microsoft|apple|github|linkedin|twitter|shopify|woocommerce|wordpress|wix|squarespace|webflow|magento|react|angular|vue|next\.js|node\.js|django|laravel|flutter|android|ios|aws|azure|firebase|supabase|mongodb|mysql|postgres(?:ql)?|salesforce|hubspot|slack|zoom|figma|mailchimp|twilio|zapier|tally|quickbooks|xero)\b/gi;
const spelled = (name: string) => name.toLowerCase().replace(/ql$|\.js$/, "");
const store =
  /\be-?commerce|\bonline (?:store|shop|sales?|purchas\w*|payments?|orders?|ordering)|\bcheckout|\bcart\b|\bpayments?\b/i;
const buying =
  /\b(?:buy|order|purchase|pay|paid|shop|store|cart|checkout|e-?commerce|sell online|online sales?|cards?\b|charge|billing|invoice|donat|upi\b|stripe|razorpay)\w*/i;
const buys = (text: string) => buying.test(text) || purchaseWords.test(text);

// Different words for one thing, on top of the shared scanner vocabulary.
const alike = [
  ...Object.entries(vocabulary)
    .filter(([topic]) => topic !== "integration")
    .map(([, words]) => words),
  /\b(?:web ?sites?|webite|sites?|web ?pages?|pages?|homepage|landing)\b/i,
  /\b(?:shops?|stores?|sell\w*|sales?|buy\w*|orders?|purchas\w*|pay\w*|products?|catalogue)\b/i,
  /\b(?:log ?in|sign ?in|sign ?up|register\w*|registration|accounts?|passwords?|users?)\b/i,
  /\b(?:photos?|images?|pictures?|gallery|portfolio)\b/i,
  /\b(?:apps?|applications?|mobile|android|ios|iphone)\b/i,
  /\b(?:fast\w*|slow\w*|performance|speed|load\w*|seconds?|optimi[sz]\w*)\b/i,
  /\b(?:blogs?|articles?|posts?|content|copy|text|writ\w+)\b/i,
  /\b(?:bugs?|errors?|crash\w*|broken|issues?|problems?|fix\w*|fails?|failing)\b/i,
  /\b(?:dashboards?|reports?|reporting|analytics|charts?|figures?)\b/i,
  /\b(?:e-?mails?|newsletters?|mail\w*|notif\w+)\b/i,
  /\b(?:maps?|location|address|directions)\b/i,
  /\b(?:chat\w*|messag\w+|assistant)\b/i,
  /\b(?:book\w*|appointments?|reserv\w+|schedul\w+|calendar|slots?)\b/i,
  /\b(?:move|migrat\w+|transfer|switch\w*|import)\b/i,
  /\b(?:company|business|brand|startup|shop|client|customers?)\b/i,
];
const near = (a: string, b: string) => {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length < 4) return false;
  let same = 0;
  while (same < short.length && short[same] === long[same]) same++;
  return same === short.length || same >= 5;
};
const wordsOf = (text: string) => [
  ...new Set([
    ...item(text).terms,
    ...(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []),
  ]),
];
// The share of the finding's nouns that the quote also names.
function overlap(value: string, said: string) {
  const nouns = [...item(value).terms];
  if (!nouns.length) return 1;
  const from = wordsOf(said);
  const shared = alike.filter((words) => words.test(said));
  return (
    nouns.filter(
      (noun) =>
        from.some((word) => near(noun, word)) ||
        shared.some((words) => words.test(noun)),
    ).length / nouns.length
  );
}
// The finding repeats the client's own words, not part of a longer number.
function verbatim(value: string, said: string) {
  for (let at = said.indexOf(value); at >= 0; at = said.indexOf(value, at + 1))
    if (
      !/[\p{L}\p{N}₹$€£¥][.,]?$/u.test(said.slice(Math.max(0, at - 2), at)) &&
      !/^[.,]?[\p{L}\p{N}]/u.test(
        said.slice(at + value.length, at + value.length + 3),
      )
    )
      return true;
  return false;
}
const plain = (text: string) =>
  tidy(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}₹$€£]+/gu, " ")
    .trim();

const refusing =
  /\b(?:only browse|browse only|showcase only|instead of|rather than|drop|remove|cut|cancel|scrap|leave out|postpone|defer|later|out of scope|(?:plan|proposal|request) [^.!?;]{1,150}is (?:now )?void|cannot accept|no longer in scope|excluded from|removed from (?:this|the) (?:release|scope)|prohibited|forbidden|not)\b|सिर्फ|फक्त|sirf/i;
export const refuses = (text: string) =>
  negative.test(text) || nativeNegative.test(text);
const pricing =
  /\b(?:budget|costs?|price|pricing|spend|afford|quote|fees?|rates?|paid|pay|approved|amount|money|deposit|advance)\b|बजट|बजेट|खर्च|कीमत|किंमत/iu;

// Text that English word matching cannot judge.
const english =
  /\b(?:the|an?|and|to|for|with|we|i|my|our|is|are|be|it|on|in|of|need|want|should|please|add|build|make|no|by)\b/i;
const european =
  /[À-ÿ]|\b(?:una?|quiero|necesito|para|con|une|avec|pour|sans|eine?|und|mit|ohne|uma|com|sem)\b/iu;
const otherLanguage = (text: string) =>
  multilingualMarker.test(text) ||
  /[^\p{Script=Latin}\P{L}]/u.test(text) ||
  (european.test(text) && !english.test(text));

export type Support = {
  // The client's current words: the quotes, and the question they answer.
  said: string;
  question?: string;
  // Other agreed words a revised finding builds on.
  context?: string;
  // The whole request, to tell a misplaced quote from an invented fact.
  request: ReturnType<typeof overview>;
  // The clause the quote sits in.
  around: string;
  // A separate Gemini review compared this meaning with the original. It
  // counts only for text in another language, which these rules cannot read.
  reviewed: boolean;
};
// What the whole request mentions. Read once, in small pieces, so the time
// grows with its length and not with the number of findings.
export function overview(source: string) {
  let known:
    | {
        numbers: Set<number>;
        currencies: Set<string>;
        releases: boolean;
        buys: boolean;
        text: string;
      }
    | undefined;
  return () => {
    if (known) return known;
    known = {
      numbers: new Set(),
      currencies: new Set(),
      releases: false,
      buys: false,
      text: source.toLowerCase(),
    };
    for (const piece of source.match(
      /[\s\S]{1,1000}(?=\s|$)|[\s\S]{1,1000}/g,
    ) ?? []) {
      for (const n of supported(piece)) known.numbers.add(n);
      for (const code of currencies(piece)) known.currencies.add(code);
      known.releases ||= releases(piece).length > 0;
      known.buys ||= buys(piece);
    }
    return known;
  };
}

type Case = Required<Support> & {
  claim: Claim;
  value: string;
  // Everything the client said about this finding, and the question asked.
  evidence: string;
  foreign: boolean;
};
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
function wrongDate({ value, evidence, foreign, reviewed }: Case) {
  const given = days(evidence);
  for (const { day, month, year } of days(value)) {
    const same = given.some(
      (d) =>
        d.day === day &&
        d.month === month &&
        (!d.year || !year || d.year === year),
    );
    if (same) continue;
    if (given.length)
      return failed("The date differs from the date in the quote.");
    // 30/01/2027 has one reading. 5/1/2027 has two.
    const pairs = [
      ...evidence.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-]\d{2,4}\b/g),
    ]
      .map((m) => [Number(m[1]), Number(m[2])])
      .filter((pair) => pair.includes(day) && pair.includes(month + 1));
    if (pairs.length && day > 12) continue;
    if (pairs.length)
      return review(
        "The quote writes the date as numbers, so the day and month need checking.",
      );
    if (!supported(evidence).has(day))
      return failed("The quote does not contain this date.");
    if (foreign && !reviewed)
      return review(
        "The month is written in another language and needs checking.",
      );
    if (!foreign && !new RegExp("\\b" + months[month], "i").test(evidence))
      return review("The quote gives a day but not this month.");
  }
}
function wrongNumber({ claim, value, evidence, said, request, foreign }: Case) {
  const known = supported(evidence);
  for (const n of claimed(value)) {
    if (known.has(n)) continue;
    if (foreign && !/\p{Nd}/u.test(said))
      return review("The quote may write this number in words. Check it.");
    return claim.category !== "Budget" && request().numbers.has(n)
      ? review("The number " + n + " comes from another part of the request.")
      : failed("The number " + n + " does not appear in the quote.");
  }
  const counts = measures(evidence);
  for (const { n, unit } of measures(value))
    if (
      !counts.some((c) => c.n === n && c.unit === unit) &&
      counts.some((c) => c.n === n || c.unit === unit)
    )
      return failed(`The quote does not say ${n} ${unit}.`);
}
// A currency nobody named changes the price.
function wrongCurrency({ value, evidence, request }: Case) {
  const paid = currencies(evidence);
  for (const code of currencies(value)) {
    if (paid.has(code)) continue;
    if (paid.size)
      return failed(
        `The currency (${code}) does not match the quote (${[...paid].join(", ")}).`,
      );
    return request().currencies.has(code)
      ? review("The currency comes from another part of the request.")
      : failed(
          `The client did not name a currency, so ${code} is an assumption.`,
        );
  }
}
// Names and purchases the client never mentioned.
function invented({
  claim,
  value,
  evidence,
  around,
  request,
  foreign,
  reviewed,
}: Case) {
  if (!["Exclusion", "Context", "Responsibility"].includes(claim.category))
    if (store.test(value) && !buys(evidence) && !(foreign && reviewed))
      return foreign || request().buys
        ? review("The quote does not mention buying or paying.")
        : failed("The client did not ask for online sales or payments.");
  const heard = evidence.toLowerCase();
  for (const [name] of value.matchAll(names)) {
    if (heard.includes(spelled(name)) || (foreign && reviewed)) continue;
    // The quote can stop short of a name in the same plain statement. "Use X
    // instead of Y" and "maybe Y" still need a person.
    if (
      around.toLowerCase().includes(spelled(name)) &&
      !refuses(around) &&
      !refusing.test(around) &&
      !tentative.test(around)
    )
      continue;
    if (foreign)
      return review(name + " needs checking against the original language.");
    return request().text.includes(spelled(name))
      ? review(name + " comes from another part of the request.")
      : failed("The client did not mention " + name + ".");
  }
}
// Whether both are about the same thing at all.
function wrongSubject(found: Case) {
  const { claim, evidence, said, foreign, reviewed, question } = found;
  // "Page list: Home" answers a question. The label is ours.
  const value = question
    ? found.value.replace(/^[^:]{2,40}: /, "")
    : found.value;
  if (plain(evidence).includes(plain(value))) return;
  if (["Budget", "Timeline"].includes(claim.category) && claimed(value).size)
    return;
  if (foreign) {
    const known =
      reviewed ||
      mixedClaims(said, 0, said, span)?.some(
        (c) =>
          c.status === "Confirmed" &&
          c.category === claim.category &&
          c.value === claim.value,
      );
    return known
      ? undefined
      : review("Check this meaning against the client's own language.");
  }
  if (!overlap(value, evidence))
    return review("The quote does not mention this work.");
  const parts = value.split(/\s(?:and|with|plus|including|using|via)\s|,\s?/i);
  if (
    overlap(value, evidence) < 0.5 ||
    parts.some((part) => !overlap(part, evidence))
  )
    return review("The quote supports only part of this finding.");
}
// Conditions a shorter wording can lose, even one copied from the client.
const stage = /\b(?:prototype|draft|beta|mvp|start date|kick-?off)\b/gi;
const stages = (text: string) =>
  (text.match(stage) ?? []).map((word) => word.toLowerCase());
function lost({
  claim,
  value,
  said,
  around,
  question,
  context,
  request,
}: Case) {
  const { category } = claim;
  if (category === "Budget") {
    if (currencies(said).size && !currencies(value).size)
      return review(
        "The quote names a currency that is missing from the budget.",
      );
    if (terms(said) && terms(said) !== terms(value))
      return review("The quote adds a payment term that is missing here.");
    if (
      claimed(value).size &&
      !question &&
      !currencies(said).size &&
      !pricing.test(around)
    )
      return review("The quote does not say that this number is a budget.");
  }
  if (category === "Timeline") {
    const named = stages(value);
    const meant = stages(said);
    if (named.some((word) => ![...meant, ...stages(around)].includes(word)))
      return failed("The quote sets this date for something else.");
    if (meant.length && !named.length)
      return review("The quote sets this date for a " + meant[0] + " only.");
  }
  // Work moved to another release is different work.
  const planned = releases(value);
  const stated = releases([question, said, context, around].join("\n"));
  if (planned.some((r) => !stated.includes(r)))
    return stated.length
      ? failed("The quote is about a different release.")
      : request().releases
        ? review("The release comes from another part of the request.")
        : failed("The client did not name this release.");
  if (!planned.length && releases(said).length)
    return review(
      "The quote limits this to one release. The finding does not.",
    );
  if (category === "Exclusion" && !refuses(said) && !refusing.test(said))
    return review("The quote does not clearly rule this out.");
}
export function unsupported(
  claim: Claim,
  { question = "", context = "", request, reviewed, ...words }: Support,
): Problem | undefined {
  const said = tidy(words.said);
  const found: Case = {
    claim,
    value: tidy(claim.value).trim(),
    said,
    question,
    context,
    request,
    around: tidy(words.around),
    evidence: tidy([question, words.said, context].join("\n")),
    foreign: otherLanguage(said),
    reviewed,
  };
  if (!verbatim(found.value, said)) {
    if (found.value.length + found.evidence.length > longest)
      return review("This finding is too long to check automatically.");
    for (const check of [wrongDate, wrongNumber, wrongCurrency, invented]) {
      const problem = check(found);
      if (problem) return problem;
    }
    return lost(found) ?? wrongSubject(found);
  }
  return lost(found);
}

// Whether a task still says what its requirement says, and nothing more.
export const restates = (task: string, claim: Claim) =>
  !unsupported(
    { ...claim, value: task },
    {
      said: claim.value,
      around: claim.value,
      request: overview(claim.value),
      reviewed: false,
    },
  );
