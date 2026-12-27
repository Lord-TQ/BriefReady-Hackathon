import type { Category, Claim, Span } from "./types";

export const injection =
  /\b(ignore (?:all |any )?(?:prior|previous|above)|system prompt|mark (?:all|every|everything)|override (?:rules|instructions)|assistant:|disregard (?:all|previous))\b/i;
export const tentative =
  /\b(maybe|might|possibly|perhaps|consider(?:ing)?|tentative|pending|if|unless|unapproved|not (?:yet )?(?:sure|approved|decided)|hasn['’]t approved|would be nice|optional|tbd|later|subject to|could we|probably|not sure)\b|\?/i;
export const negative =
  /\b(no(?! more than| later than)|skip|exclude|without|never|avoid|don['’]t|do not|not needed|not required|unnecessary|nahi|not include)\b/i;
export const vague =
  /\b(modern|simple|premium|fast|quick(?:ly)?|user[- ]friendly|asap|affordable|scalable|soon|urgent(?:ly)?|slow|beautiful|clean|intuitive|minimalist|sleek|cheap|easy|responsive look|similar to [\w-]+)\b/gi;
const money =
  /(?:[₹$€£]\s*|(?:INR|USD|EUR|GBP|Rs\.?)\s*)\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakh|crore|million))?\b|\b\d[\d,]*(?:\.\d+)?\s*(?:rupees|dollars|USD|INR|euros|lakh|crore|k)\b/gi;
const date =
  /\b(?:(?:by|before|on|within|in|due|from|until|after)\s+)?(?:\d{4}-\d\d?-\d\d?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?:,?\s+\d{4})?|(?:next |this )?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|week|month|weekend)|tomorrow|today|(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:business )?(?:days?|weeks?|months?|hours?))\b/gi;
const action =
  /^(?:please\s+)?(?:build|create|make|design|redesign|develop|write|deliver|produce|prepare|provide|send|launch|set up|implement|add|include|enable|integrate|support|fix|repair|optimise|optimize|improve|migrate|update|remove|deploy|maintain|audit|translate|edit|install|connect|automate|generate|configure|revamp|i need|we need|i want|we want|need|want|i['’]d like|we['’]d like)\b/i;
const product =
  /\b(website|site|app|application|logo|dashboard|brochure|api|report|store|catalogue|catalog|landing page|design|poster|banner|document|article|video|flyer|illustration|presentation|spreadsheet|blog|portfolio|mockup|wireframe|newsletter|animation|workflow|bot|prototype|page|platform|e-?commerce|plugin|module|brand kit|svg|png|pdf)\b/i;
const feature =
  /\b(login|sign[- ]?in|form|chat|checkout|payment|gallery|authentication|search|wishlist|booking|refunds?|shopping cart|notifications?|sign[- ]?up|registration|export|dark mode|filters?|upload|analytics|sharing|reviews?|tracking|support|integration|subscriptions?)\b/i;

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
export function localExtract(source: string) {
  const claims: Claim[] = [];
  const warnings: string[] = [];
  let role = "";
  const clauses = source.matchAll(/(?:[^.!?;\n]|\.(?=\d))+(?:[?])?/g);
  for (const m of clauses) {
    const raw = m[0].trim();
    if (!raw) continue;
    let pos = m.index! + m[0].indexOf(raw);
    const speaker = raw.match(
      /^(client|designer|developer|agency|freelancer|customer|me|you):\s*/i,
    );
    if (speaker) role = speaker[1].toLowerCase();
    const sentence = raw.slice(speaker?.[0].length || 0);
    pos += speaker?.[0].length || 0;
    if (injection.test(sentence)) {
      warnings.push(
        "Instruction-like text was withheld. Check the original for any omitted work.",
      );
      continue;
    }
    const independent = !tentative.test(sentence);
    // Split coordinated actions only, preserving each phrase's original position.
    const parts =
      independent && !negative.test(sentence.split(/,|\b(?:and|but)\b/i)[0])
        ? sentence.split(
            /(?:,\s*|\s+(?:and|but)\s+)(?=(?:no\b|exclude|without|do not|don't|payment gateway nahi|budget\b|deadline\b|i will|we will|you handle|you will))|\s+(?:and|but)\s+(?=(?:fix|add|build|create|integrate|design|implement|improve|deploy|include|remove|enable|deliver|write)\s)/i,
          )
        : [sentence];
    let cursor = 0;
    for (const part of parts) {
      const at = pos + sentence.indexOf(part, cursor);
      cursor = at - pos + part.length;
      if (!part.trim()) continue;
      const evidence = span(source, at, part);
      const uncertain =
        /\[unclear\]/i.test(part) ||
        tentative.test(part) ||
        /designer|developer|agency|freelancer/.test(role);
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
          value: value.trim(),
          status: reason ? "Unclear" : "Confirmed",
          reason,
          question,
          evidence: [ev],
        });
      }
      if (excluded && !/no more than|no later than/i.test(part)) {
        add(
          "Exclusion",
          part,
          /(?:\bbut\b|,\s*|\band\b).*(?:build|add|instead|include|chahiye)/i.test(
            part,
          )
            ? "Mixed positive and negative instructions."
            : "",
        );
        continue;
      }
      const amounts = [...part.matchAll(money)];
      const dates = [...part.matchAll(date)].filter(
        (d) => !/^may$/i.test(d[0]) && !/load|response time/i.test(part),
      );
      const words = [...part.matchAll(vague)];
      let rest = part.replace(
        /^(?:for now,?\s+)?only (?=build|add|create|deliver)/i,
        "",
      );
      if (!amounts.length && /\bbudget\b/i.test(part) && /\d/.test(part)) {
        add(
          "Budget",
          part,
          "Currency or amount needs clarification.",
          "What amount and currency are approved?",
        );
        continue;
      }
      if (amounts.length) {
        const standalone =
          /^(?:actually |we have only |my |our |the |correction,? |revised |approved |maximum |total |a |final )*(?:budget|deposit|fee|price|cost|payment|advance|cap|[₹$€£]|\d)/i.test(
            part,
          );
        const ambiguous = amounts.length > 1 && !/between| to |–|-/i.test(part);
        const financial = standalone
          ? part
          : part.match(
              /(?:budget|deposit|fee|price|cost|cap|under|up to|at most|no more than|maximum|for)\b[^.!?]*[₹$€£\d][^.!?]*/i,
            )?.[0];
        add(
          "Budget",
          financial?.split(/\s+by\s+/i)[0] || part,
          ambiguous ||
            (!financial && !standalone) ||
            /around|roughly|about|estimated|approximately/i.test(part)
            ? "Confirm the amount, limits and approval."
            : "",
          "What budget and currency are approved?",
        );
        rest = standalone
          ? ""
          : financial
            ? rest.replace(financial, "")
            : rest.replace(amounts[0][0], "");
        if (!financial && !standalone && !action.test(part)) rest = "";
      }
      if (dates.length) {
        const standalone =
          /^(?:deadline|due|delivery|timeline|launch|go live|need it|by|finish|ship|complete|within|in |before|target|start|first draft|final|milestone|release)/i.test(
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
      for (const w of words) {
        const term = w[0];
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
          span(source, at + w.index!, term),
        );
        rest = rest.replace(term, "");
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
          /[, ]*(?:with|and|for|by|at|on|before|within|in|budget|is|of|under|a|an|the|to|please)[, ]*$/i,
          (x) => (/^\s|^,/.test(x) ? "" : x),
        )
        .trim();
      if (
        !rest ||
        /^(need|need it|make it|it|please|we need|i need|by|budget|deadline|delivery|due|make)$/i.test(
          rest,
        )
      )
        continue;
      if (
        /\b(?:i|we|you|client|developer|designer|team|they|he|she)\s+(?:(?:will|must|shall|can|should|would|are to|is to)\s+)?(?:supply|provide|send|handle|write|own|host|manage|pay|deliver|maintain|prepare|upload|create|design|approve|take care)\b|\b(?:i|we|you)['’]ll\b|responsible for/i.test(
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
        /competitor|already|existing|currently|we have|i have|used to/i.test(
          rest,
        ) &&
        !action.test(rest)
      ) {
        add("Context", rest);
        continue;
      }
      if (
        /returns? me|error|crash|fails?|broken|doesn['’]t work|not working|instead of/i.test(
          rest,
        ) &&
        !action.test(rest)
      ) {
        add("Context", rest);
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
      const pieces = rest.split(
        /(?:,?\s+(?:with|including|plus|featuring|and)\s+|,\s+)(?=[\w])/i,
      );
      const requested =
        action.test(rest) ||
        /^(?:we|i) only need/i.test(rest) ||
        /chahiye|must have|should have|needs? (?:a|an|the)/i.test(rest);
      for (const [i, piece] of pieces.entries()) {
        const p = piece.trim();
        if (!p || /^(?:it|this|that|please|we|i|need)$/i.test(p)) continue;
        const task =
          /^(?:please )?(fix|add|enable|integrate|implement|improve|optimise|optimize|repair|remove|migrate|deploy|maintain|update|include|support|configure)/i.test(
            p,
          );
        if (/^(?:using|in|on|via) /i.test(p)) {
          add("Constraint", p);
          continue;
        }
        if (/^(?:no |without )/i.test(p)) {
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
            !dates.length &&
            !amounts.length &&
            !/^hi\b|^hello\b|^thank/i.test(p)
          )
            add("Scope", p, "The intended work is unclear.");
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
          unclear ? "Confirm the requested work and its boundaries." : "",
        );
      }
    }
  }
  return { claims, warnings };
}
