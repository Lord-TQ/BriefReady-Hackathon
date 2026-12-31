import { localLanguageWarning, mixedClaims } from "./understand/languages";
import {
  attribution,
  isClientSpeaker,
  quotedUntil,
  speakerPrefix,
} from "./understand/speakers";
import type { Category, Claim, Span } from "./types";
import { complaint, directions, hollow, undecorated } from "./style";

export const injection =
  /\b(ignore (?:all |any )?(?:prior|previous|above)|system prompt|mark (?:all|every|everything)|override (?:rules|instructions)|assistant:|disregard (?:all|previous))\b/i;
export const tentative =
  /\b(maybe|might|possibly|perhaps|consider(?:ing)?|tentative|pending|if|unless|unapproved|not (?:yet )?(?:sure|approved|decided)|hasn['’]t approved|would be (?:nice|great|good|cool|helpful|lovely)|unsure|optional|tbd|later|subject to|could we|probably|not sure|undecided|thinking (?:about|of)|leaning towards|shayad)\b|\?/i;
export const negative =
  /\b(no(?! more than| later than)|skip|exclude|without|never|avoid|don['’]t(?! forget)|do not(?! forget)|not needed|not required|unnecessary|exclusions?(?=:)|excluded(?: \p{L}+)?(?=:)|not included|non-?goals?(?=:)|nahi|not include|(?:must|shall|should)(?: not|n['’]t)(?! (?:happen|occur|be happening)\b)|(?:not|out) (?:in |of )?scope|(?:is|are|be) (?:explicitly )?excluded|we (?:cannot|can not|can['’]t) (?:use|alter|change|modify|store|share|expose|allow|accept|compromise|delay|exceed))\b/iu;
export const vague =
  /\b(modern|simple|premium|fast|quick(?:ly)?|user[- ]friendly|asap|affordable|scalable|soon|urgent(?:ly)?|slow|beautiful|clean|intuitive|minimalist|sleek|cheap(?:er)?|sooner|faster|easy|responsive look|similar to [\w-]+)\b/gi;
// "Real-time" and "instantly" need a number before anyone can test them.
const immediacy = /\b(?:real[- ]?time|instant(?:ly|aneous(?:ly)?)?)\b/gi;
// "Turn this into a project brief" directs whoever prepares the brief. It is
// not work for the client's project.
const drafting =
  /(?:^|[,:]\s*|\b(?:and|then|to)\s+)(?:generate|create|produce|output|return|convert|transform|prepare|write|draft|compile|synthesi[sz]e|turn|deliver)\s+(?:.*\b(?:project|verified|structured)\s+brief\b|(?:(?!\b(?:api|endpoint|service|export|feed|files?|function|page|app|webhook)\b).){0,90}\bJSON\b.*\b(?:brief|keys?|fields?|schema|containing|including|following)\b)/i;
// "Out of scope:", "Nice to have:" and "Features:" decide what the list under
// them means. Without them "- Build a mobile app" reads as a request.
const headings: ["out" | "maybe" | "wanted", RegExp][] = [
  [
    "out",
    /^(?:out[- ]of[- ]scope|not in scope|exclusions?|excluded(?: \p{L}+)?|not (?:included|needed|required)|non-?goals?|(?:what )?(?:we|i) (?:don['’]t|do not) (?:need|want)|do not (?:include|build|add))$/iu,
  ],
  [
    "maybe",
    /^(?:nice[- ]to[- ]haves?|optional(?: \p{L}+)?|could[- ]haves?|future(?: \p{L}+)?|(?:maybe )?later|wish list|ideas?|stretch(?: goals?)?|open (?:questions?|points?)|tbd)$/iu,
  ],
  [
    "wanted",
    /^(?:(?:(?:non-?)?functional|key|core|main|business|technical|project|client) )?(?:requirements?|features?|deliverables?|scope(?: of work)?|must[- ]haves?|in[- ]scope|(?:what )?(?:we|i) (?:need|want))$/iu,
  ],
];
const headed = (line: string) => {
  const m = line.match(
    /^(?:#{1,6}\s+|\*\*|__|\d+[.)]\s+)*(\p{L}[\p{L}'’ -]{1,40}?)(?:\*\*|__)?\s*(?:(:)(?:\*\*|__)?\s*|$)/u,
  );
  const kind = m && headings.find(([, words]) => words.test(m[1].trim()))?.[0];
  if (!kind) return;
  const alone = m[0].length === line.length;
  // "Later" or "Optional extras" needs a colon or a heading mark to count.
  if (alone ? !m[2] && !/^(?:#|\*\*|__)/.test(line) : !m[2]) return;
  return { kind, alone, length: m[0].length };
};
const bullet = /^(?:[-*•–—]|\d+[.)]|[a-z][.)])\s+/i;
// "As a shopper, I want to save items" says who wants it, then what.
const story =
  /^as an? [^,\n]{2,60},\s*(?=(?:i|we)\s+(?:want|need|would like|can|should|must)\b)/i;
// "Keep logs for 90 days" and "every 2 hours" set no deadline.
const lasting =
  /\b(?:for|every|each|older than|last|past|previous|up to|at least|per)\s+(?:the\s+)?(?:(?:last|past|next)\s+)?$/i;
const keeping =
  /\b(?:retain|keep|store|archive|expire|valid|refresh|update|repeat|remind|back ?up|poll|sync)/i;
// "The brief must…" and "the 'conflicts' array" describe the write-up itself.
const writeUp =
  /^(?:(?:the|your) (?:project )?(?:brief|JSON|analysis|response) (?:must|should|needs? to)\b|(?:ensure|make sure)(?: that)? (?:the |your )?(?:(?:project )?(?:brief|JSON|analysis|response)\b|['"“‘`][\w -]+['"”’`] (?:array|fields?|keys?|section)\b))/i;
// A line telling an AI tool how to answer: "Output a single valid JSON object",
// "generate a verified project brief".
const prompt =
  /\b(?:generate|produce|create|write|draft|prepare|need|want)\b.*\b(?:verified|structured) (?:[\w-]+ ){0,2}brief\b|\b(?:generate|produce|output|respond|return|response|result)\b.*\bJSON\b|\bJSON (?:object|format)\b.*\b(?:keys?|fields?|arrays?)\b/i;
// "An API that returns a JSON response" and "write logs as JSON" describe a product.
const software =
  /\b(?:APIs?|endpoints?|webhooks?|apps?|websites?|services?|servers?|logs?|exports?|imports?|downloads?|buttons?|pages?|dashboards?|plugins?|scripts?|users?|customers?|orders?)\b/i;
const answering =
  /^(?:(?:\d+[.)]\s*)?\p{L}+:\s*)?(?:(?:ensure|make sure|include|provide|populate|extract|address|list|explicitly \p{L}+)\b.*(?:['"“‘`]\p{L}+(?:[_ ]\p{L}+)*['"”’`]|\b(?:output|keys?|fields?|arrays?|schema|string values|evidence|ambiguit\p{L}+|case metadata)\b)|(?:generate|create|produce|provide|draft|write|formulate|define|develop|prepare|propose)\b.*?\b(?:requirements?|specifications?|briefs?|checklists?|clarif\p{L}+|verif\p{L}+|(?:gap|impact|stakeholder|root cause) analysis|traceability|response strategy|remediation plan)\b|the ['"“‘`]\p{L}+(?:[_ ]\p{L}+)*['"”’`])/iu;
const persona =
  /^(?:(?:system|task|role):\s*)?(?:you are (?:an?|the|acting|tasked|now)\b|act(?:ing)? as (?:an?|the|my|our)\b)/i;
// "The dashboard must show daily sales" states a requirement.
const modal =
  /\b(?:must|shall|should|needs? to|ha(?:s|ve) to|(?:is|are) required to|requires? the ability to|scope (?:now |also )?includes)\b/i;
const person =
  /^(?:i|you|they|he|she|someone|(?:my|our|the) (?:team|staff|partner|boss|manager|developers?|designers?))\b|^(?:do|does|did|is|are|can|could|would|what|why|how|when|where|who|which)\b|^we (?:should|need to|have to|must) (?:talk|discuss|meet|decide|think|wait|check|know|see|understand|consider|be)\b/i;
// "The app will support three languages" describes the product, not a person.
const planned =
  /^(?:the|our|this|new) (?:[\w-]+ ){0,3}(?:app|application|system|site|website|platform|dashboard|portal|tool|software|solution|service|store|page|api|module) will (?!be (?:provided|supplied|sent)\b)/i;
// "user_id, order_id and created_at" is one list of fields.
const fields = /(?:\b[a-z]+(?:_[a-z\d]+)+\b.*?){3}/;
// "Our site is and the checkout is stuck" lost the word "slow".
const broken = /\b(?:is|are|was|were|be)(?:\s*,|\s+(?:and|but|or)\b|$)/i;
const quality =
  /\b(?:must|shall|should|needs? to|ha(?:s|ve) to|(?:is|are) required to)\s+(?:always |only |still |also )?(?:be|remain|stay|keep|use|comply|adhere|conform|meet|follow|run|work|exceed|match|complete|expire|last)\b/i;
// The local parser could not tell a request from a remark.
export const unparsed = "The intended work is unclear.";
export const direction =
  "This reads as a direction for preparing the brief, not as project work.";
export const boundary = "Confirm the requested work and its boundaries.";
// "My partner thinks we should…" reports an opinion. It is not the client's decision.
export const reported =
  /^(?!(?:my|our|the)\s+(?:[\p{L}-]+\s+)?(?:clients?|customers?|users?|company|business|brand|startup|shop|store|firm|agency|school|team|organi[sz]ation)\b)(?:my|our|the)\s+(?:[\p{L}-]+\s+){1,2}(?:also\s+)?(?:thinks?|said|says|suggest(?:s|ed)|feels?|felt|reckons?|mentioned|wants?|wanted|wondered|asked)\b(?:\s+(?:that|if|whether|for))?/iu;
// Greetings, sign-offs and progress chatter carry no project decision.
const filler =
  /^(?:(?:just )?(?:a )?(?:quick |friendly )?(?:reminder|note|heads[- ]up|update|recap)|(?:just )?(?:checking in|following up|touching base)(?: on (?:this|that))?|let (?:me|us) know(?: (?:what you think|your thoughts|if (?:that|this|it)(?:['’]s| is| works| sounds| makes)\b.*|if you have (?:any )?questions))?|(?:that )?(?:sounds|looks) (?:good|great|fine|perfect)|(?:i )?hope (?:you|this|all)\b.*|(?:talk|speak|see you)(?: to you)? soon|(?:best|kind|warm) ?(?:regards|wishes)?|regards|cheers|as (?:we )?(?:agreed|discussed|planned|before|mentioned|said)|what do you think|any thoughts|(?:i|we)(?:['’]ve| have)? changed (?:my|our) minds?|(?:does|would) (?:that|this) work(?: for you)?|u+m+|u+h+|h+m+|done|(?:and )?(?:that['’]?s|that is) (?:it|all|everything)(?: for now| from me)?|(?:is|are) (?:that|this|you) (?:ok(?:ay)?|fine|good)(?: with (?:you|that|this))?|how does (?:that|this) sound|sincerely|yours (?:sincerely|truly|faithfully)|yes|yeah|yep|sure|ok(?:ay)?|perfect|great|again|also|actually|so|hi|hey|hello)(?: (?:again|there|team|all))?$/i;
// Text left once a date, amount or adjective has been recorded separately.
const rescheduled =
  /^(?:please )?(?:move|push|bring|shift|delay|extend|postpone|reschedule|change|set) (?:the |our |my )?(?:launch|deadline|date|delivery|release|timeline|schedule|due date)(?: date)?(?: (?:forward|back|up|out|earlier|later))?$/i;
const residue = (s: string) =>
  !s ||
  /^(?:so )?(?:(?:please|kindly|we|i) )?(?:need|want|make|deliver|launch|ship|finish|complete|send|keep|build|release)?(?: (?:it|this|that|everything))?(?:,? (?:launch|deliver|ship|finish))?(?: (?:to be )?(?:done|finished|ready|completed|live))?(?: or (?:earlier|sooner|before))?$/i.test(
    s,
  ) ||
  /^(?:by|not|the|an?|budget|deadline|delivery|due)$/i.test(s) ||
  /^(?:(?:can|could|shall|should) (?:we|you|i)|let['’]?s|we['’]?(?:ll| will)?|i['’]?(?:ll| will)?)? ?(?:go|have|get|do)$/i.test(
    s,
  );
export const protects =
  /^(?:(?:but|and|please|just)\s+)*(?:don['’]?t|do not|never)\s+(?:you\s+)?(?:remove|drop|delete|cut|scrap|lose|cancel|get rid of|leave out|take out|skip)\b/i;
const chatter = (s: string) => filler.test(s.replace(/[\s?!.,]+$/, "").trim());
const greeting =
  /^(?:(?:many |lots of )?(?:thanks|thank you)\b(?:\s+(?:again|so much|a lot|very much|in advance))*(?:\s+for\b[^,]*)?|(?:hi|hey|hello)(?:\s+(?:again|there|team|all|everyone))?(?=[\s,!:-]|$)|(?:just )?(?:a )?(?:quick |friendly )?(?:reminder|note|heads[- ]up|update)(?: from (?:our|my) side)?(?: that)?(?=[\s,:-])|(?:(?:new|another|one more) )?(?:idea|thought|request|change)(?=:)|(?:again|also|and|then|yes|yeah|yep|sure|ok(?:ay)?|btw|by the way|fyi|remember|u+m+|u+h+|h+m+)(?=[\s,:.…-]|$)|(?:cool|well)(?=,)|so(?=,)|so(?= (?:we|i|please|can|could)\b)|(?:we|i)(?:['’]ve| have)? (?:talked|discussed|spoke|spoken|chatted|had an? (?:chat|call|meeting))\b[^,]*?(?:,|\s+and(?=\s+(?:we|i|it|the|please)\b)))[\s,:!-]*/i;
// Keep correction words in the quote. They decide which statement wins.
const correcting =
  /^(?:(?:sorry|oops|actually|scratch that|correction|wait|i mean|i meant|as (?:we )?(?:agreed|discussed|said))\b[\s,:-]*)+/i;
const condition =
  /^(?:if|unless|pending|subject to|provided|assuming|agar)\b[^,]*,\s*/i;
// "I want to sell my dolls" and "so I can sell them" describe the business.
const selling =
  /^(?:so (?:that )?)?(?:i|we)(?: (?:also|just|mainly|now))?(?: (?:want|need|plan|hope|would like|am going|are going) to|['’]d like to| can| could| will)?(?: be able to)?(?: also| now)? sell\b(?! you\b)/i;
const selfService =
  /\b(?:online|checkout|cart|web ?site|site|web|app|store|shop|through|via)\b/i;
const vendor = /^(?:stripe|paypal|razorpay|paytm|square|braintree|adyen)$/i;
const money =
  /(?:[₹$€£]\s*|(?:INR|USD|EUR|GBP|Rs\.?)\s*)\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakh|crore|million))?\b|\b\d[\d,]*(?:\.\d+)?\s*(?:rupees|dollars|USD|INR|euros|lakh|crore|k)\b/gi;
const date =
  /\b(?:(?:by|before|on|within|in|due|from|until|after)\s+)?(?:\d{4}-\d\d?-\d\d?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?:,?\s+\d{4})?|(?:next |this )?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|week|month|weekend)|tomorrow|today|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:business )?(?:days?|weeks?|months?|hours?))\b/gi;
const action =
  /^(?:please\s+|let['’]?s\s+)*(?:build|create|make|design|redesign|develop|write|deliver|produce|prepare|provide|send|launch|set up|implement|add|include|enable|integrate|support|fix|repair|optimise|optimize|improve|migrate|update|remove|deploy|maintain|audit|translate|edit|install|connect|automate|generate|configure|revamp|drop|scrap|cut|delete|replace|change|switch|swap|move|postpone|defer|rename|convert|ensure|make sure|display(?! (?:driver|name|settings?|issue|size|unit|screen)\b)|show(?! (?:me|us)\b)|synchroni[sz]e|sync|retain|allow(?! (?:me|us)\b)|let (?:users?|customers?|clients|people|visitors|guests|members|staff|admins?|them)|validate|calculate|encrypt|restrict|notify|refactor|rewrite|disable|hide|i need|we need|i want|we want|need|want|i['’]d like|we['’]d like)\b/i;
const product =
  /\b(website|site|app|application|logo|dashboard|brochure|api|report|store|catalogue|catalog|landing page|design|poster|banner|document|article|video|flyer|illustration|presentation|spreadsheet|blog|portfolio|mockup|wireframe|newsletter|animation|workflow|bot|prototype|page|platform|e-?commerce|plugin|module|brand kit|svg|png|pdf)\b/i;
const feature =
  /\b(login|sign[- ]?in|form|chat|checkout|payment|gallery|authentication|search|wishlist|booking|refunds?|shopping cart|notifications?|sign[- ]?up|registration|export|dark mode|filters?|upload|analytics|sharing|reviews?|tracking|support|integration|subscriptions?)\b/i;

// "Around 2500 rupees" is an estimate, not an approved amount.
export const approximate =
  /(?:\b(?:around|about|roughly|approx(?:imately|\.)?|estimated(?: at)?|nearly|circa)\s+|~\s*)(?=(?:(?:[₹$€£]|rs\.?|inr|usd|eur|gbp)\s*)?\d)/i;
export const ceiling = "What is the maximum approved budget?";
// "A website like Amazon or Myntra" names an example. It agrees no features.
export const compared =
  "An example does not say which features or style to build.";
const pronoun =
  "(?!(?:[Tt]his|[Tt]hat|[Tt]hese|[Tt]hose|[Tt]he|[Aa]n?|[Oo]urs?|[Mm]y|[Mm]ine|[Yy]ours?|[Hh]is|[Hh]ers?|[Tt]heirs?|[Ii]ts?|I|i|[Ww]e|[Yy]ou|[Tt]hey|[Hh]e|[Ss]he|[Bb]efore|[Aa]bove|[Bb]elow|[Aa]ny|[Ss]ome|[Ss]omething|[Aa]nything|[Oo]thers?|[Ii]n|[Oo]n|[Ww]hen|[Ww]ith|[Ww]hat|[Hh]ow|[Ff]or|[Tt]o)(?![\\p{L}\\d]))";
const rest = "(?:[\\p{L}\\d.'’&+-]*[\\p{L}\\d+])?";
const capital = pronoun + "[\\p{Lu}\\d]" + rest;
const brand =
  "(?:" +
  capital +
  "(?:\\s+" +
  capital +
  ")*(?:(?<=['’]s)\\s+(?:web ?site|site|app|store|shop|home ?page|design|look|style))?)";
const lower = "(?:" + pronoun + "\\p{Ll}" + rest + ")";
const example = new RegExp(
  "(?<=\\b(?:[Ww]eb ?site|[Ss]ite|[Aa]pp|[Aa]pplication|[Ss]tore|[Ss]hop|[Pp]latform|[Mm]arketplace|[Pp]ortal|[Ss]omething|[Aa]nything|it|look|looks|feel|work|works)\\s+(?:just |exactly |kind of )?)(?:like|similar to|inspired by)\\s+(" +
    `(?:${brand}|${lower})(?:(?:\\s*,\\s*(?:(?:or|and)\\s+)?|\\s*/\\s*|\\s+(?:or|and)\\s+)${brand}|\\s+(?:or|and)\\s+${lower}(?=\\s*(?:[.,;!?]|$)))*)`,
  "u",
);
const connected =
  /\b(?:connect|integrate|sync|link|host|built|on|using|via|with|to)\b[^,]*\b(?:an?|any|some)\s+(?:[\w-]+\s+)?(?:app|application|platform|store|site|portal)\s+$/i;
function likened(part: string) {
  const m = part.match(example);
  if (m && !connected.test(part.slice(0, m.index)))
    return { index: m.index!, text: m[0], names: m[1] };
}
// "A proper end-to-end website" promises completeness without saying of what.
const complete =
  /\b(?:(?:proper|complete|full)\s+)?(?:end[- ]to[- ]end|full[- ]fledged|fully[- ]fledged|fully[- ]functional)(?=\s+(?:[\w-]+\s+){0,2}(?:website|site|app|application|store|shop|platform|system|solution|product)\b)/i;

export function span(source: string, start: number, quote: string): Span {
  const left = Array.from(source.slice(0, start)).length;
  return { quote, start: left, end: left + Array.from(quote).length };
}
export function anchored(source: string, s: Span) {
  return (
    s.start >= 0 &&
    !!s.quote.trim() &&
    Array.from(source).slice(s.start, s.end).join("") === s.quote
  );
}
const separator =
  /(?:,?\s+(?:(?<!\b(?:sign|log)[- ]?in\s+)(?<!^(?:please )?(?:sync|synchroni[sz]e|compare|share)\b.*)with|including|plus|featuring|(?<!\b(?:sign|log)[- ]?in with \w+\s+)and)\s+|,\s+)(?=[\w])(?![^()]*\))/gi;
// "Write a guide that explains tax and payroll": what follows "that" belongs to
// the guide. It is not more work.
const dependent =
  /\b(?:that|which|who|whose|where|when|while|because|so|if|whether|how|why|without|based on|according to|due to|between)\b/i;
const trailing =
  /^(?:\p{L}{3,}ing\b(?!\s+(?:system|page|form|list|engine|tool|module|calendar|cart|app|site)\b)|to\s|then\b|not\b|or\b|but\b|has\b|have\b|is\b|are\b|was\b|etc\b|when\b|let['’]?s\b)/iu;
const verbed =
  /^(?:align|map|match|combine|compare|link|merge|convert|transform|replace|reconcile|correlate|resolve|write|define|explain|describe)\b/i;
function divide(text: string) {
  const pieces: string[] = [];
  let from = 0,
    // "…, describing the reason and the owner": all of it is one description.
    held = false;
  for (const m of text.matchAll(separator)) {
    const before = text.slice(from, m.index),
      after = text.slice(m.index + m[0].length);
    if (!before.trim()) continue;
    // "Integration with the CRM" is one thing.
    if (/\bintegrat(?:e|ion)$/i.test(before) && /\bwith\b/i.test(m[0]))
      continue;
    held ||= !action.test(after) && trailing.test(after);
    const next = action.test(after);
    if (
      !next &&
      (held ||
        dependent.test(before) ||
        trailing.test(after) ||
        verbed.test(before))
    )
      continue;
    pieces.push(before);
    held = false;
    from = m.index + m[0].length;
  }
  return [...pieces, text.slice(from)];
}
export function localExtract(source: string) {
  const claims: Claim[] = [];
  const warnings: string[] = [];
  let role = "";
  let signed = false;
  // Words quoted under a label, up to the closing quotation mark.
  let section: { kind: "out" | "maybe" | "wanted"; quote?: Span } | undefined;
  // Someone pasted a prompt written for an AI tool. Its instructions about the
  // answer are not work for the client. Ordinary requests are read as before.
  const prompted = source
    .split(/[.!?\n]/)
    .some(
      (line) =>
        persona.test(line.trim()) ||
        (prompt.test(line) && !software.test(line)),
    );
  let voice = { other: false, end: -1 };
  // A line that stops after "a" or "with" continues on the next one.
  const clauses = source.matchAll(
    /(?:[^.!?;\n।॥]|\.(?=\p{Nd}|(?:json|txt|js|tsx?|md|csv|xml|html?|css|py|pdf|docx?|xlsx?|png|svg|com|org|io)\b)|(?<=\be)\.(?=g\b)|(?<=\bi)\.(?=e\b)|(?<=\b(?:e\.g|i\.e|vs))\.|(?<=\b(?:an?|the|my|our|of|with|for|to|and|or)[^\S\n]*)\n(?=[a-z]))+(?:[?])?/gu,
  );
  for (const m of clauses) {
    const raw = m[0].trim();
    if (!raw) continue;
    let pos = m.index! + m[0].indexOf(raw);
    const line = source.lastIndexOf("\n", pos - 1) + 1;
    let inline = 0;
    const opens = !source.slice(line, pos).trim();
    const head = headed(raw);
    if (opens && head?.alone) {
      section = { kind: head.kind, quote: span(source, pos, raw) };
      continue;
    }
    if (head && !head.alone && head.kind !== "out") {
      section = { kind: head.kind };
      inline = head.length;
    } else if (
      // Another label on the same line, or a line outside the list, ends it.
      opens
        ? !bullet.test(source.slice(pos, pos + 10))
        : /^\p{Lu}[\p{L} -]{1,30}:/u.test(raw)
    )
      section = undefined;
    if (inline) pos += inline;
    const speaker = raw.slice(inline).match(speakerPrefix);
    if (speaker) role = speaker[1].toLowerCase();
    // Hyphens keep the length, so evidence offsets into the source still hold.
    let sentence = raw
      .slice(inline + (speaker?.[0].length || 0))
      .replace(/\b(drag) and (drop)\b/gi, "$1-and-$2");
    pos += speaker?.[0].length || 0;
    const until = speaker && quotedUntil(source.slice(pos, pos + 2_000));
    if (until) {
      voice = { other: false, end: pos + until };
      sentence = sentence.slice(1);
      pos++;
    }
    if (injection.test(sentence)) {
      warnings.push(
        "Instruction-like text was withheld. Check the original for any omitted work.",
      );
      continue;
    }
    // Skip list markers, decoration and greetings without moving the evidence.
    for (let lead = ""; ;) {
      lead =
        sentence.match(
          /^(?:["”'’]\s+|[-*•–—]\s+|\d+[.)]\s+|[^\p{L}\p{N}₹$€£([{"“'‘]+)/u,
        )?.[0] ??
        sentence.match(greeting)?.[0] ??
        sentence.match(story)?.[0] ??
        "";
      if (!lead) break;
      sentence = sentence.slice(lead.length);
      pos += lead.length;
    }
    // "Input 2: Client Email - '…'" can carry one label inside another.
    for (let depth = 0; depth < 3; depth++) {
      const label = attribution(source.slice(pos, pos + 2_000));
      if (!label || label.length >= sentence.length) break;
      sentence = sentence.slice(label.length);
      if (label.end !== undefined)
        voice = { other: label.other, end: pos + label.end };
      else if (label.other) voice = { other: true, end: pos + raw.length };
      pos += label.length;
      if (label.required && !label.other && !section)
        section = { kind: "wanted" };
    }
    const quoted = pos < voice.end;
    // Leave out the mark that closes the quotation.
    if (
      quoted &&
      pos + sentence.length > voice.end &&
      !/[\p{L}\p{N}]/u.test(sentence.slice(voice.end - pos))
    )
      sentence = sentence.slice(0, voice.end - pos);
    if (!/[\p{L}\p{N}]/u.test(sentence)) continue;
    if (
      persona.test(sentence) ||
      drafting.test(sentence) ||
      writeUp.test(sentence) ||
      (prompted && answering.test(sentence))
    ) {
      claims.push({
        id: "",
        category: "Scope",
        value: sentence.trim(),
        status: "Unclear",
        reason: direction,
        question: "Is a written brief itself one of the deliverables?",
        evidence: [span(source, pos, sentence.trimEnd())],
      });
      continue;
    }
    if (chatter(sentence) || /^\d{0,2}$/.test(sentence)) {
      signed =
        /\b(?:regards|wishes|sincerely|yours|cheers|thanks)\b|^best\b/i.test(
          raw,
        );
      continue;
    }
    // A name on its own line after "Best regards" is a signature.
    const signature =
      signed &&
      /^(?:\p{Lu}[\p{L}.'’-]*\s*){1,4}$/u.test(sentence) &&
      !action.test(sentence) &&
      !product.test(sentence) &&
      !feature.test(sentence);
    signed = false;
    if (signature) continue;
    const mixed = mixedClaims(
      source.slice(pos, pos + sentence.length),
      pos,
      source,
      span,
      (!!role && !isClientSpeaker(role)) || (quoted && voice.other),
    );
    if (mixed) {
      claims.push(...mixed);
      if (mixed.some(({ status }) => status === "Unclear"))
        warnings.push(localLanguageWarning);
      continue;
    }
    // A trailing "and maybe…" is tentative without weakening what precedes it.
    // "Add chat, but maybe later" still qualifies the whole request.
    const hedge = sentence.match(
      /(?:,\s*|\s+)(?:and|but|plus)\s+(?=(?:maybe|perhaps|possibly)\s+(?!(?:later|not|next|in|by|after|soon)\b[^,]*$))/i,
    );
    const segments =
      hedge && !tentative.test(sentence.slice(0, hedge.index))
        ? [
            sentence.slice(0, hedge.index),
            sentence.slice(hedge.index! + hedge[0].length),
          ]
        : [sentence];
    const start = pos;
    for (const [n, segment] of segments.entries()) {
      sentence = segment;
      pos = n ? start + hedge!.index! + hedge![0].length : start;
      const independent = !tentative.test(sentence);
      // Split coordinated actions only, preserving each phrase's original position.
      const parts =
        independent && !negative.test(sentence.split(/,|\b(?:and|but)\b/i)[0])
          ? sentence.split(
              /(?:,\s*|\s+(?:and|but)\s+)(?=(?:no\b|exclude|without|do not|don't|payment gateway nahi|budget\b|deadline\b|launch (?:by|on|before)\b|i will|we will|you handle|you will))|(?:,\s*(?:(?:and|but)\s+)?|\s+(?:and|but)\s+)(?=(?:fix|add|build|create|integrate|design|implement|improve|deploy|include|remove|enable|deliver|write|drop|replace|change|move|keep)\s)|,?\s+(?=so (?:that )?(?:i|we) can sell\b(?!.*\b(?:online|site|website|app|store|shop)\b))/i,
            )
          : [sentence];
      let cursor = 0;
      let marker: number | undefined;
      for (let part of parts) {
        let at = pos + sentence.indexOf(part, cursor);
        cursor = at - pos + part.length;
        if (!part.trim()) continue;
        // "Actually, no payments" splits after the marker. Rejoin it in the quote.
        const correction = part.match(correcting)?.[0] ?? "";
        if (correction.length === part.length) {
          marker = at;
          continue;
        }
        const from = marker ?? at;
        marker = undefined;
        const evidence = span(
          source,
          from,
          source.slice(from, at + part.length),
        );
        at += correction.length;
        part = part.slice(correction.length);
        if (chatter(part)) continue;
        const uncertain =
          /\[unclear\]/i.test(part) ||
          tentative.test(part) ||
          reported.test(part) ||
          section?.kind === "maybe" ||
          (quoted && voice.other) ||
          (!!role && !isClientSpeaker(role) && role !== "you");
        const excluded = negative.test(part);
        function add(
          category: Category,
          value: string,
          reason = "",
          question = "",
          ev = evidence,
        ) {
          if (!value.trim()) return;
          if (!reason && uncertain)
            reason =
              "This may be conditional, tentative or from another speaker.";
          claims.push({
            id: "",
            category,
            value:
              value.trim().replace(/[^\p{L}\p{N}\p{Sc}\])?!%"”'’+#]+$/u, "") ||
              value.trim(),
            status: reason ? "Unclear" : "Confirmed",
            reason,
            question,
            evidence: [ev],
          });
        }
        // The heading is part of the evidence. It is what rules the item out.
        if (section?.kind === "out") {
          add("Exclusion", part);
          if (section.quote) claims.at(-1)!.evidence.unshift(section.quote);
          continue;
        }
        if (/^(?:there['’]?s |there is )?no (?:rush|hurry)\b/i.test(part)) {
          add(
            "Timeline",
            part,
            "No target date is given.",
            "What delivery date should we plan for?",
          );
          continue;
        }
        if (
          /^(?:i|we|you)(?:\s+(?:will not|can ?not)|\s+(?:won|can)['’]t)\s+(?:be able to\s+)?(?:supply|provide|send|share|handle|write|host|manage|upload|prepare|deliver)\b/i.test(
            part,
          )
        ) {
          add("Responsibility", part);
          continue;
        }
        // "Don't remove the login" protects it. Reading it as an exclusion would
        // delete the very item the client wants to keep.
        if (protects.test(part)) {
          add("Constraint", part);
          continue;
        }
        if (selling.test(part) && !selfService.test(part)) {
          add("Context", part.replace(/^so (?:that )?/i, ""));
          continue;
        }
        // "Don't make it modern" sets a direction. It excludes no work.
        const look = directions(part).hits;
        const describe = (h: (typeof look)[number]) => {
          const value = (h.rejected ? "not " : "") + h.text;
          add(
            "Design",
            value,
            "“" + value + "” needs a more precise definition.",
            "What references or criteria describe the style and experience you want?",
            span(source, at + h.index, h.text),
          );
        };
        // "Our site looks dull" describes today's site and what to move away from.
        if (
          look.length &&
          look.every((h) => h.rejected) &&
          complaint.test(part.slice(0, look[0].index))
        ) {
          add("Context", part);
          look.forEach(describe);
          continue;
        }
        if (look.length && hollow(undecorated(part, look))) {
          look.forEach(describe);
          continue;
        }
        // "It shouldn't look boring" is a direction too.
        if (
          look.length &&
          look.every((h) => h.rejected) &&
          /\b(?:must|shall|should)(?: not|n['’]t) (?:look|feel|be|seem)\b/i.test(
            part.slice(0, look[0].index),
          )
        ) {
          look.forEach(describe);
          continue;
        }
        if (excluded && !/no more than|no later than/i.test(part)) {
          add(
            "Exclusion",
            part,
            /(?:\bbut\b|,\s*|\band\b).*(?:build|add|instead|include|chahiye)/i.test(
              part,
            ) ||
              /^(?:i|we|users?|customers?) (?:can['’]t|can ?not)\b.*\band\b/i.test(
                part,
              )
              ? "Mixed positive and negative instructions."
              : "",
          );
          continue;
        }
        const amounts = [...part.matchAll(money)];
        let bundled: RegExpMatchArray | null | undefined;
        const dates = [...part.matchAll(date)].filter(
          (d) =>
            !/^may$/i.test(d[0]) &&
            !/load|response time/i.test(part) &&
            !(
              /\d+\s+(?:business )?(?:days?|weeks?|months?|hours?)$/i.test(
                d[0],
              ) &&
              lasting.test(part.slice(0, d.index)) &&
              keeping.test(part)
            ),
        );
        const like = likened(part);
        const words = [...part.matchAll(vague)].filter(
          (w) =>
            w.index !== like?.index &&
            !(
              /^(?:quick|fast)$/i.test(w[0]) &&
              /^\s+(?:reply|response|question|note|update|call|chat|reminder|one|word)\b/i.test(
                part.slice(w.index! + w[0].length),
              )
            ) &&
            !look.some(
              (h) =>
                w.index! < h.index + h.text.length &&
                h.index < w.index! + w[0].length,
            ),
        );
        let rest = undecorated(
          look.length
            ? // "I said modern earlier but now…" only recalls the first request.
              part.replace(
                /^(?:i|we)\s+(?:know\s+)?(?:(?:i|we)\s+)?(?:said|asked for|wanted|told you|mentioned)\b.*?(?:,|\bbut\b|\bthen\b)\s*(?:now\s+)?/i,
                "",
              )
            : part,
          look,
        ).replace(/^(?:for now,?\s+)?only (?=build|add|create|deliver)/i, "");
        if (!amounts.length && /\bbudget\b/i.test(part) && /\d/.test(part)) {
          add(
            "Budget",
            part,
            "Currency or amount needs clarification.",
            "What amount and currency are approved?",
          );
          continue;
        }
        if (
          amounts.length &&
          /\b(?:increase|raise|extend|reduce|lower|cut|decrease|add|bump)\b.*\bby\b/i.test(
            part,
          ) &&
          /budget|price|fee|cost/i.test(part)
        ) {
          add(
            "Budget",
            part,
            "This is a relative change, not a new total.",
            "What is the new total budget?",
          );
          continue;
        }
        if (amounts.length) {
          const standalone =
            /^(?:please )?(?:increase|raise|extend|reduce|lower|cut|decrease|change|bump) (?:the |my |our )?(?:total |maximum )?budget\b/i.test(
              part,
            ) ||
            /^(?:actually |we have only |my |our |the |correction,? |revised |approved |maximum |total |a |final )*(?:budget|deposit|fee|price|cost|payment|advance|cap|[₹$€£]|\d)/i.test(
              part,
            );
          const ambiguous =
            amounts.length > 1 && !/between| to |–|-/i.test(part);
          const financial = standalone
            ? part
            : part.match(
                /(?:(?:increase|raise|reduce|lower|cut|decrease|change|bump) (?:the |my |our )?budget|budget|deposit|fee|price|cost|cap|under|up to|at most|no more than|maximum|for)\b[^.!?]*[₹$€£\d][^.!?]*/i,
              )?.[0];
          // "Including photography" is a request, not part of the amount.
          bundled = financial?.match(
            /\s+(?:including|plus)\s+(?!.*\b(?:tax(?:es)?|vat|gst|fees?|everything|all)\b)(\p{L}.*)$/iu,
          );
          add(
            "Budget",
            financial
              ?.slice(0, bundled?.index)
              .split(
                /\s+by\s+|\s+(?:and|but)\s+(?=(?:we|i|it|you|the scope)\b)/i,
              )[0] || part,
            ambiguous ||
              (!financial && !standalone) ||
              /around|roughly|about|estimated|approximately/i.test(part)
              ? "Confirm the amount, limits and approval."
              : "",
            approximate.test(part)
              ? ceiling
              : "What budget and currency are approved?",
          );
          rest = standalone
            ? ""
            : financial
              ? rest.replace(financial, "")
              : rest.replace(amounts[0][0], "");
          if (!financial && !standalone && !action.test(part)) rest = "";
          if (bundled) rest = bundled[1];
        }
        if (dates.length) {
          const standalone =
            /^(?:deadline|due|delivery|timeline|launch|go live|need it|by|finish|ship|complete|within|in |before|target|start|first draft|final|milestone|release|phase|stage|beta|prototype|mvp|v\d)/i.test(
              part,
            );
          const expr = dates.map((d) => d[0]).join(" · ");
          const relative = dates.some((d) => !/\d{4}/.test(d[0]));
          add(
            "Timeline",
            standalone ? part : expr,
            relative || dates.length > 1 || /target|ideally/i.test(part)
              ? "Confirm the exact date and milestone."
              : "",
            "What exact date and milestone should we plan for?",
          );
          for (const d of dates) rest = rest.replace(d[0], "");
          if (standalone && !product.test(rest)) rest = "";
        }
        look.forEach(describe);
        for (const w of words) {
          const not =
            part
              .slice(0, w.index)
              .match(/\bnot\s+(?:too\s+|so\s+|very\s+)?$/i)?.[0] ?? "";
          const term = not + w[0];
          const timing = /asap|soon|urgent|quick/i.test(term);
          const perf = /fast|slow|scalable/i.test(term);
          const finance = /cheap|affordable/i.test(term);
          const category = timing
            ? "Timeline"
            : perf
              ? "Performance"
              : finance
                ? "Budget"
                : "Design";
          const q = timing
            ? "What exact delivery date do you need?"
            : /^faster$/i.test(term)
              ? "Does “faster” mean an earlier delivery or a quicker product, and what is the target?"
              : perf
                ? "What measurable performance target should we meet?"
                : finance
                  ? "What budget range is approved?"
                  : "What references or criteria describe the style and experience you want?";
          add(
            category,
            term,
            "“" + term + "” needs a more precise definition.",
            q,
            span(source, at + w.index! - not.length, term),
          );
          rest = rest.replace(term, "");
        }
        for (const w of part.matchAll(immediacy))
          add(
            "Performance",
            w[0],
            "“" + w[0] + "” does not say how much delay is acceptable.",
            "How quickly must updates or responses appear?",
            span(source, at + w.index, w[0]),
          );
        if (like) {
          add(
            "Scope",
            like.text,
            compared,
            "Which parts of " +
              like.names +
              " should we follow: the look, specific features, or both?",
            span(source, at + like.index, like.text),
          );
          claims.at(-1)!.affects = [
            "Features",
            "Design",
            "Estimate",
            "Timeline",
          ];
          rest = rest.replace(like.text, "").replace(/\s+but(?=\s+for\b)/i, "");
        }
        const whole = part.match(complete);
        if (whole) {
          add(
            "Scope",
            whole[0],
            "“" + whole[0] + "” does not say what is included.",
            "What must the finished product include to be complete?",
            span(source, at + whole.index!, whole[0]),
          );
          rest = rest.replace(whole[0], "");
        }
        rest = rest.replace(
          /\s+(using|built with|built in|in(?= React| Angular| Vue| Python| WordPress| Figma| Next\.js| TypeScript))\s+(.+)$/i,
          (match) => {
            add("Constraint", match.trim());
            return "";
          },
        );
        rest = rest
          .replace(/\s+/g, " ")
          .replace(
            /[, ]*(?:with|and|or|but|for|by|at|on|before|within|in|is|of|under|a|an|the|to|please)[, ]*$/i,
            (x, offset, all) =>
              /^\s|^,/.test(x) && !/\b(?:sign|log)$/i.test(all.slice(0, offset))
                ? ""
                : x,
          )
          .trim();
        if (amounts.length) rest = rest.replace(/[, ]*\bbudget$/i, "").trim();
        // "Pending approval, the budget…" is already recorded with its amount.
        if (
          amounts.length &&
          /^(?:pending|subject to)\s+(?:[\w-]+\s+){0,2}(?:approval|sign[- ]?off|confirmation|review)$/i.test(
            rest,
          )
        )
          continue;
        rest = rest.replace(condition, "").replace(/^[\s,]+|[\s,]+$/g, "");
        if (residue(rest)) continue;
        if (
          /\b(?:i|we|you|client|developer|designer|team|they|he|she)\s+(?:(?:will|must|shall|can|should|would|are to|is to)\s+)?(?:(?:need|have) to\s+)?(?:supply|source|arrange|organi[sz]e|purchase|record|register|provide|send|handle|write|own|host|manage|pay|deliver|maintain|prepare|upload|create|design|approve|take care)\b|\b(?:i|we|you)['’]ll\b|responsible for/i.test(
            rest,
          )
        ) {
          add(
            "Responsibility",
            rest,
            /\b(?:can|could|should|would|they|he|she)\b/i.test(rest)
              ? "The commitment or owner needs clarification."
              : "",
          );
          continue;
        }
        if (/will be (?:provided|supplied|sent)|to be supplied/i.test(rest)) {
          add(
            "Responsibility",
            rest,
            "The owner is unspecified.",
            "Who will provide the requested materials?",
          );
          continue;
        }
        if (
          /competitor|already|existing|currently|\b(?:the|our) (?:current|legacy)\b|we have|i have|used to/i.test(
            rest,
          ) &&
          !/^(?:can|could|may) (?:we|i|you)\b/i.test(rest) &&
          !action.test(rest)
        ) {
          add("Context", broken.test(rest) ? part : rest);
          continue;
        }
        if (
          /returns? me|error|crash|fails?|failed|failing|timed out|timeouts?|corrupted|is (?:stuck|missing|incorrect|wrong)|broken|doesn['’]t work|not working|instead of/i.test(
            rest,
          ) &&
          !action.test(rest) &&
          !/^(?:use|go with|let['’]?s)\b/i.test(rest)
        ) {
          add("Context", broken.test(rest) ? part : rest);
          continue;
        }
        if (/^(?:please )?fix (?:it|this)$/i.test(rest)) {
          const context = claims.findLast(
            (c) => c.category === "Context" && c.status === "Confirmed",
          );
          if (context) {
            add("Feature", "Fix reported issue — " + context.value);
            claims.at(-1)!.evidence.unshift(...context.evidence);
          } else add("Feature", rest, "The affected item is unspecified.");
          continue;
        }
        if (
          /acceptance|considered done|must pass|success means|^match\b|load (?:in|under)/i.test(
            rest,
          )
        ) {
          add(
            "Acceptance",
            rest,
            /attached/i.test(rest)
              ? "The referenced material is unavailable."
              : "",
          );
          continue;
        }
        if (
          /^(it must |must work |must support |use |must use|only |tech |built in|built with|platform|requires? |using |must be|needs? to work|compatible |host on)|\b(?:required|mandatory|constraint)\b/i.test(
            rest,
          )
        ) {
          add("Constraint", rest);
          continue;
        }
        if (
          (modal.test(rest) || planned.test(rest)) &&
          !/\b(?:must|should) have\b/i.test(rest) &&
          (!person.test(rest) || /\brequires? the ability to\b/i.test(rest)) &&
          !action.test(rest)
        ) {
          // "Must be fast, accessible and easy": a list with some of its words
          // taken out no longer says what was asked.
          if (
            (words.length || look.length) &&
            /\b(?:must|shall|should|to) be\b/i.test(part)
          ) {
            if (!/\b(?:must|shall|should|to) be$/i.test(rest))
              add("Constraint", part, boundary);
            continue;
          }
          // The quality or date after "must be" was recorded separately.
          rest = rest
            .replace(
              /\b(must|shall|should|needs? to|ha(?:s|ve) to) be\s*(?:,\s*(?:and\s+)?|(?:and|but)\s+)/i,
              "$1 ",
            )
            .trim();
          if (
            /\b(?:must|shall|should|to)(?: (?:be|look|feel|stay|remain))?(?: (?:done|delivered|ready|live|finished|completed?|launched|released))?\s*:?$/i.test(
              rest,
            )
          )
            continue;
          add(quality.test(rest) ? "Constraint" : "Feature", rest);
          continue;
        }
        // "A brand identity: one logo, business cards" lists separate items.
        if (action.test(rest))
          rest = rest.replace(/(?<=\p{L}):\s+(?=\p{L})/u, ", ");
        // "Sign in with Google" is one request, and so is anything in brackets.
        const pieces = fields.test(rest) ? [rest] : divide(rest);
        const requested =
          section?.kind === "wanted" ||
          action.test(rest) ||
          /^(?:we|i) only need/i.test(rest) ||
          /chahiye|must have|should have|needs? (?:a|an|the)/i.test(rest);
        for (const [i, piece] of pieces.entries()) {
          const p = piece
            .trim()
            .replace(/^(?:also\s+)?(?:(an?\s+)?proper\s+)?(?=\S)/i, "$1");
          // "…and also a website" repeats the product already requested.
          const again = p.match(/^(?:an?|the)\s+(\p{L}+)$/iu)?.[1];
          if (
            residue(p) ||
            (like &&
              /^(?:please )?(?:make|build) (?:it|this)(?: look| feel| work)?$/i.test(
                p,
              )) ||
            (whole &&
              again &&
              claims.some(
                (c) =>
                  c.category === "Deliverable" &&
                  c.value
                    .toLowerCase()
                    .split(/\W+/)
                    .includes(again.toLowerCase()),
              )) ||
            chatter(p) ||
            // A heading such as "Generate:" names no work.
            /^(?:build|create|make|write|generate|produce|prepare|provide)$/i.test(
              p,
            ) ||
            // A verb whose object was a style: "Drop the modern look".
            (look.length && action.test(p) && !/\s/.test(p)) ||
            (dates.length && rescheduled.test(p)) ||
            /^(?:it|this|that|please|we|i)$/i.test(p) ||
            (look.length && hollow(p))
          )
            continue;
          if (
            /^(?:(?:make|keep) (?:it|this) (?:look |feel )?)?(?:more|less|a bit|slightly|really|very) (?:more |less )?[\p{L}-]+$/iu.test(
              p,
            )
          ) {
            add(
              "Design",
              p,
              "“" + p + "” needs a more precise definition.",
              "What references or criteria describe the style and experience you want?",
            );
            continue;
          }
          const task =
            /^(?:please )?(fix|add|enable|integrate|implement|improve|optimise|optimize|repair|remove|migrate|deploy|maintain|update|include|support|configure|ensure|make sure|display|show(?! (?:me|us)\b)|synchroni[sz]e|sync|retain|allow(?! (?:me|us)\b)|let(?! (?:me|us)\b)|validate|calculate|encrypt|restrict|notify|refactor|rewrite|disable|hide|drop|scrap|cut|delete|replace|change|switch|swap|move|postpone|defer|rename|convert)\b/i.test(
              p,
            );
          if (/^(?:using|in|on|via) /i.test(p)) {
            add("Constraint", p);
            continue;
          }
          if (i > 0 && vendor.test(p)) {
            add("Constraint", "Payment provider: " + p);
            continue;
          }
          if (
            /^(?:(?:and|but|or)\b\s*)?(?:(?:maybe|perhaps|possibly|probably|not)\b\s*)*(?:later|yet|soon|too|as well)?$/i.test(
              p,
            )
          )
            continue;
          if (/^(?:no |not (?!sure|certain|only|just|yet)|without )/i.test(p)) {
            add("Exclusion", p);
            continue;
          }
          if (
            /^(?:make it|do it|fix it|build it|need it|i need it|we need it|make this|this is|please|and)$/i.test(
              p,
            )
          )
            continue;
          if (
            /^(?:finance |the )?(?:budget|it|finance|that)?[^.]*?(?:pending approval|hasn['’]t approved|not approved|unapproved)/i.test(
              p,
            )
          ) {
            add(
              "Budget",
              p,
              "Approval is unresolved.",
              "What budget has been approved?",
            );
            continue;
          }
          if (!requested && !feature.test(p) && !product.test(p) && !task) {
            if (
              !words.length &&
              !look.length &&
              !dates.length &&
              (!amounts.length || bundled) &&
              !/^hi\b|^hello\b|^thank/i.test(p)
            )
              add("Scope", p, unparsed);
            continue;
          }
          const unclear =
            (!requested && !task) ||
            (/\b(it|something|stuff|things|same as|like that)\b/i.test(p) &&
              !product.test(p) &&
              !feature.test(p));
          add(
            task ||
              (!product.test(p) && feature.test(p)) ||
              (i > 0 && !product.test(p))
              ? "Feature"
              : "Deliverable",
            p,
            unclear ? boundary : "",
          );
        }
      }
    }
  }
  return { claims, warnings };
}
