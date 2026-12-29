// One reading of visual direction, shared by the original brief and follow-ups.
// Separate word lists let "modern" become a design finding while "vintage"
// stayed inside "vintage website", so the two were never compared.
const vocabulary =
  "modern|vintage|retro|classic|classy|minimalist(?:ic)?|minimal|contemporary|rustic|playful|industrial|futuristic|traditional|elegant|luxurious|luxury|bold|colou?rful|vibrant|bright|pastel|monochrome|black[- ]and[- ]white|professional|corporate|formal|casual|fun|funky|quirky|sleek|edgy|grunge|gothic|bohemian|boho|art[- ]deco|old[- ]school|old[- ]fashioned|trendy|chic|sophisticated|artistic|hand[- ]drawn|brutalist|flat|nostalgic|cozy|cosy|cute|dark|moody|fancy|whimsical|earthy|victorian|scandinavian|cyberpunk|steampunk|maximalist|y2k|serious|feminine|masculine|loud|calm|techy|high-tech|gritty|clean|simple|premium|stylish|cool|attractive|eye[- ]catching|dull|boring|plain";
const manner =
  "look(?:ing|s)?|colou?rs?|palettes?|styled?|styling|designs?|aesthetics?|themed?|feel(?:ing)?|vibes?|direction|approach|inspired|ish|tone|mood|touch(?:es)?|elements?|accents?|twist|flair|influences?|shades?|tones?|ideas?|concepts?|routes?|types?(?: of)?";
const surface =
  "web ?sites?|webite|sites?|web ?pages?|pages?|landing pages?|home ?pages?|apps?|applications?|logos?|posters?|brochures?|flyers?|banners?|interface|ui|layouts?|templates?|portfolio|videos?|packaging|illustrations?|presentations?|menus?|invitations?|business cards?|leaflets?|book covers?|covers?|labels?|stickers?|t-?shirts?|thumbnails?|trailers?|animations?|infographics?|slides?|slide decks?|icons?|dashboards?|headers?|ones?|version";
const business =
  "stores?|shops?|brands?|business(?:es)?|boutiques?|cafes?|cafés?";
// Words that can follow a style used on its own: "make it vintage please".
const after =
  "and|or|but|not|instead|rather|than|over|please|pls|now|this|for|with|to|into|in|like|too|though|if|maybe|again|anymore|overall|as|so|because|since|is|isn|was|would|will|works?|suits?|fits?|feels?|doesn|does|won|may|might|might|could|should|from|on|by|thanks|kind|sort|then|at|which|that|no|only|better|i|we|it|the|my|our|you|mixed|meets|plus|earlier|before|originally|previously|initially|first|again|yes";
const filling =
  "it|to|be|look|looks|feel|feels|a|an|the|so|too|very|that|this|our|its|more|really|overly|anything|something|website|site|app|design|style|stay|being|going|go|for|current|old|original|existing|quite|such|as|of|make|have|keep|with|in|any|all|kind|sort|totally|completely";

const decade = "(?:19)?[2-9]0['’]?s";
const word = new RegExp(
  `(?<![\\p{L}\\p{N}-])(?:${vocabulary}|${decade})(?!\\p{L})`,
  "giu",
);
// "Like it's from the 70s" names a style. "In business since the 90s" does not.
const period = new RegExp(
  `\\b(?:like|inspired|${manner})(?!\\p{L})[^.!?]{0,30}$`,
  "iu",
);
const origin =
  /(?:\blike\s+)?(?:\b(?:it['’]?s|it was|it is|something)\s+)?(?:\b(?:(?:straight|right)\s+)?(?:out of|from|in|with)\s+)?(?:\b(?:the|an?)\s+)?$/i;
const against = new RegExp(
  `(?:\\b(?:not|no|nor|never|no longer|instead of|rather than|than|over|less|too|without|avoid|drop(?:ping)?|lose|losing|ditch(?:ing)?|scrap|remove|forget|from|away from|tired of|bored of|sick of|hate|dislike|against|anything but|(?:changed|changing) (?:my|our) minds? (?:about|on)|stop|skip|replac(?:e|ing))|(?:do|does|did|is|are|was|were|would|should|must|can|could)(?:n['’]?t| not))(?:\\s+(?:want|like|need|love|prefer))?(?:\\s+(?:${filling}))*\\s+$`,
  "iu",
);
const dismissed = new RegExp(
  `^(?:[\\s-]+(?:${manner}|${surface}))?\\s+(?:is out|isn['’]?t|is not|doesn['’]?t|does not|won['’]?t|no longer|(?:is|feels?|looks?) (?:too|wrong|boring|dated|cold)|was a mistake|is gone)\\b`,
  "iu",
);
// "The site is boring" complains. "I want it to be boring" asks.
export const complaint =
  /(?:\b(?:is|are|was|were|seems?|looks|feels|sounds)|['’]s)\s+(?:(?:so|very|really|quite|a bit|kind of|pretty|just)\s+)*$/i;
const recalled = new RegExp(
  `\\b(?:was|were|used to be|originally|earlier|previously|initially|before|said|says|asked for|told you|wanted|mentioned|agreed on)(?:\\s+(?:${filling}|we|i|you|wanted|asked))*\\s+$`,
  "iu",
);
const converting =
  /\b(?:chang|switch|turn|convert|updat|swap|mov|mak|transition|shift|replac|go|went)\w*\b/i;

const canon = (w: string) =>
  w
    .toLowerCase()
    .replace(/[- ]+/g, "-")
    .replace(/^colou?rful$/, "colourful")
    .replace(/^minimal(?:istic)?$/, "minimalist")
    .replace(/^luxury$/, "luxurious")
    .replace(/^cosy$/, "cozy");

// Styles that pull in opposite directions. "Clean and modern" can coexist.
const poles: [RegExp, RegExp][] = [
  [
    /^(?:vintage|retro|classic|traditional|old-school|old-fashioned|nostalgic|victorian|art-deco|rustic|(?:19)?[2-8]0['’]?s)$/,
    /^(?:modern|contemporary|futuristic|sleek|trendy|cyberpunk)$/,
  ],
  [
    /^(?:minimalist|clean|simple|flat|monochrome|black-and-white)$/,
    /^(?:bold|colourful|vibrant|funky|quirky|grunge|edgy|whimsical|maximalist|loud)$/,
  ],
  [/^(?:dark|moody|gothic)$/, /^(?:bright|pastel|vibrant|colourful)$/],
  [
    /^(?:professional|corporate|formal|serious|elegant|luxurious|sophisticated|premium|classy)$/,
    /^(?:playful|fun|casual|quirky|cute|funky|whimsical|grunge)$/,
  ],
  [
    /^(?:dull|boring|plain)$/,
    /^(?:stylish|cool|attractive|eye-catching|bold|colourful|vibrant|bright|loud|playful|fun|funky|quirky|edgy|trendy)$/,
  ],
];
export const clashes = (a: string[], b: string[]) =>
  a.some((x) =>
    b.some((y) =>
      poles.some(
        ([l, r]) => (l.test(x) && r.test(y)) || (r.test(x) && l.test(y)),
      ),
    ),
  );

const things =
  "web ?sites?|webite|sites?|web ?pages?|landing pages?|home ?pages?|online stores?|apps?|applications?|logos?|posters?|brochures?|flyers?|banners?|videos?|packaging|illustrations?|presentations?|menus?|invitations?|business cards?|leaflets?|covers?|labels?|stickers?|t-?shirts?|thumbnails?|trailers?|animations?|infographics?|slide decks?|icons?";
const thing = (s?: string) =>
  s &&
  (/site|webite|page|store|app/i.test(s)
    ? "product"
    : s.toLowerCase().replace(/s$/, ""));

export type Hit = {
  word: string;
  index: number;
  text: string;
  // The descriptive phrase, such as "with a modern look".
  phrase: string;
  rejected: boolean;
  // What the style applies to. A vintage logo can sit on a modern website.
  target?: string;
  // "A vintage clothing website" may describe the goods, not the design.
  loose?: boolean;
};
export type Directions = {
  hits: Hit[];
  wanted: string[];
  rejected: string[];
  // "Modern or vintage" leaves the choice open.
  open: boolean;
};

// `loose` also reads "a vintage clothing website" as a possible direction. Use
// it only where the client is asked to confirm, never to edit a brief.
export function directions(text: string, loose = false): Directions {
  const maybe = new Set<number>();
  const found = [...text.matchAll(word)].filter((m) => {
    const before = text.slice(0, m.index);
    let rest = text.slice(m.index! + m[0].length);
    // "Clean, modern website": every adjective in the list describes it.
    for (;;) {
      const next = rest.match(
        new RegExp(
          `^(?:\\s*[,/&]\\s*|\\s+(?:and\\s+|or\\s+)?)(?:${vocabulary})(?!\\p{L})`,
          "iu",
        ),
      );
      if (!next) break;
      rest = rest.slice(next[0].length);
    }
    if (/^\d/.test(m[0]))
      return (
        /^\s*(?:not )?\d+['’]?s\s*$/.test(text) ||
        period.test(before) ||
        new RegExp(`^[\\s-]+(?:${manner}|${surface})(?!\\p{L})`, "iu").test(
          rest,
        )
      );
    if (/^dark$/i.test(m[0]) && /^[\s-]*(?:mode|themes?)\b/i.test(rest))
      return false;
    if (new RegExp(`^[\\s-]+(?:${manner})(?!\\p{L})`, "iu").test(rest))
      return true;
    if (
      new RegExp(
        `^\\s+(?:(?:online|web|mobile|e-?commerce|event|business|ios|android|shopify|wordpress|responsive|(?:one|single|multi)[- ]page)\\s+)?(?:${surface})(?!\\p{L})`,
        "iu",
      ).test(rest)
    )
      return true;
    // "My vintage store" says what the client owns, not how it should look.
    if (
      new RegExp(`^\\s+(?:online\\s+)?(?:${business})(?!\\p{L})`, "iu").test(
        rest,
      )
    )
      return (
        loose &&
        !/\b(?:my|our|for an?|for the|own an?|run an?)\s+$/i.test(before) &&
        !!maybe.add(m.index!)
      );
    if (
      loose &&
      new RegExp(
        `^(?:\\s+[\\p{L}-]+){1,2}\\s+(?:${surface})(?!\\p{L})`,
        "iu",
      ).test(rest) &&
      !new RegExp(`^\\s+(?:${after})\\b`, "iu").test(rest)
    )
      return !!maybe.add(m.index!);
    // "It would be cool to add chat" and "That's cool" describe no design.
    if (
      /^cool$/i.test(m[0]) &&
      /(?:^\s*|\b(?:would be|that is|sounds)\s+(?:(?:really|very|so|pretty)\s+)?|['’]s\s+(?:(?:really|very|so|pretty)\s+)?)$/i.test(
        before,
      )
    )
      return false;
    const alone =
      /^\s*(?:$|[^\p{L}\p{N}\s-])/u.test(rest) ||
      /^\s*(?:->|=>|→)/.test(rest) ||
      new RegExp(`^\\s+(?:${after})(?!\\p{L})`, "iu").test(rest);
    if (!alone) return false;
    if (/\b(?:headings?|titles?|text|fonts?)\s+(?:in\s+)?$/i.test(before))
      return false;
    // "The shoes are vintage" describes stock. "It should be vintage" is a request.
    return (
      !/\b(?:is|are|was|were)\s+(?:(?:very|so|all|really|quite)\s+)*$/i.test(
        before,
      ) ||
      new RegExp(
        `\\b(?:it|this|everything|design|look|style|theme|og|original|first|old|${surface})\\b`,
        "iu",
      ).test(before)
    );
  });
  const hits: Hit[] = [];
  const past: boolean[] = [];
  found.forEach((m, i) => {
    const before = text.slice(0, m.index);
    const rest = text.slice(m.index! + m[0].length);
    const prev = found[i - 1];
    const between = prev
      ? text.slice(prev.index! + prev[0].length, m.index)
      : undefined;
    const chained =
      between !== undefined &&
      /^\s*(?:,|\/|&|(?:,\s*)?(?:and|or|nor))\s*$/i.test(between);
    const tail = rest.match(
      new RegExp(`^[\\s-]+(?:${manner})(?!\\p{L})`, "iu"),
    )?.[0];
    // "A vintage style website" still needs its article.
    const names = new RegExp(`^\\s+(?:${surface})(?!\\p{L})`, "iu").test(
      rest.slice(tail?.length ?? 0),
    );
    const lead = /^\d/.test(m[0])
      ? before.match(origin)![0]
      : tail && !names
        ? (before.match(
            /(?:\b(?:with|in|having)\s+)?(?:\b(?:an?|the)\s+)?$/i,
          )?.[0] ?? "")
        : "";
    hits.push({
      word: canon(m[0]),
      index: m.index!,
      text: m[0],
      phrase: lead + m[0] + (tail ?? ""),
      rejected:
        // "From the 70s" is an origin, not a move away from it.
        against.test(/^\d/.test(m[0]) ? before.replace(origin, " ") : before) ||
        dismissed.test(rest) ||
        (/^(?:dull|boring|plain)$/i.test(m[0]) && complaint.test(before)) ||
        (chained && hits[i - 1].rejected),
    });
    const ahead = rest.match(
      new RegExp(
        `^(?:[\\s-]+(?!(?:with|and|but)\\b)[\\p{L}-]+){0,2}?\\s+(${things})(?!\\p{L})`,
        "iu",
      ),
    )?.[1];
    const behind = [
      ...before.matchAll(new RegExp(`(?<!\\p{L})(${things})(?!\\p{L})`, "giu")),
    ].at(-1)?.[1];
    const hit = hits.at(-1)!;
    hit.target = thing(ahead ?? behind);
    if (maybe.has(m.index!)) hit.loose = true;
    past.push(recalled.test(before));
  });
  // "Keep it modern but make the logo vintage" styles two different things.
  if (hits.some((h) => h.target && h.target !== "product"))
    for (const h of hits) h.target ??= "product";
  // "Change the modern look to vintage" and "modern → vintage" name both ends.
  hits.forEach((hit, i) => {
    const next = hits[i + 1];
    if (!next || next.rejected) return;
    const between = text.slice(hit.index + hit.text.length, next.index);
    const arrow = /^\s*(?:->|=>|→)\s*$/.test(between);
    const toward = new RegExp(
      `^(?:[\\s-]+(?:${manner}|${surface}|${filling}))*\\s+(?:to|into|with|for|by)(?:\\s+(?:${filling}))*\\s+$`,
      "iu",
    ).test(between);
    if (
      arrow ||
      (toward &&
        (converting.test(text.slice(0, hit.index)) ||
          /^\s*to\s*$/i.test(between)))
    )
      hit.rejected = true;
  });
  // "I said modern, but I want vintage" replaces the earlier wish.
  if (hits.some((h, i) => !h.rejected && !past[i]))
    hits.forEach((h, i) => {
      if (past[i]) h.rejected = true;
    });
  const wanted = [
    ...new Set(hits.filter((h) => !h.rejected).map((h) => h.word)),
  ];
  const rejected = [
    ...new Set(hits.filter((h) => h.rejected).map((h) => h.word)),
  ].filter((w) => !wanted.includes(w));
  return {
    hits,
    wanted,
    rejected,
    open:
      wanted.length > 1 &&
      hits.some(
        (h, i) =>
          i > 0 &&
          !h.rejected &&
          !hits[i - 1].rejected &&
          /\bor\b/i.test(
            text.slice(hits[i - 1].index + hits[i - 1].text.length, h.index),
          ),
      ),
  };
}

const empty =
  /^(?:i|we|you|it|its|the|a|an|my|our|your|this|that|and|or|but|so|to|for|of|with|in|on|as|like|want|wants|wanted|need|prefer|rather|would|should|could|can|may|might|must|will|be|is|are|am|was|look|looks|looking|feel|feels|go|going|went|do|make|making|have|keep|stay|something|anything|everything|thing|more|less|very|really|bit|little|instead|please|now|actually|maybe|perhaps|possibly|probably|think|thinking|let|lets|not|no|nor|style|styled|design|theme|aesthetic|vibe|direction|change|changed|switch|switching|convert|turn|replace|swap|mind|minds|better|love|than|over|from|into|by|if|possible|also|too|sure|about|anymore|kind|kinda|sort|overall|one|ones|version|d|m|s|ll|re|ve|t|don|doesn|isn|never|longer|see|said|say|earlier|before|used|originally|again|still|then|out|mix|both|touch|touches|elements|just|completely|totally|quite|bored|tired|sick|how|what|works|suits|fits)$/i;
// True when nothing but the wording around a style is left.
export const hollow = (s: string) =>
  (s.match(/[\p{L}\p{N}]+/gu) ?? []).every((t) => empty.test(t));

// Remove the descriptions and keep the requested item. Only words left dangling
// by a removed style are trimmed, so "Google sign in" keeps its ending.
export function undecorated(text: string, hits = directions(text).hits) {
  const solid = hits.filter((h) => !h.loose);
  if (!solid.length) return text;
  const gap = "\u0000";
  let out = text;
  for (const h of solid) out = out.replace(h.phrase, gap);
  return (
    out
      .replace(
        /\u0000(?:(?:[\s,/&]|\b(?:and|or|but|not|very|more|less|too)\b)*\u0000)+/gi,
        gap,
      )
      .replace(
        /[\s,]*\b(?:instead of|rather than|not|over|than)(?:\s+(?:an?|the))?\s*\u0000(?:\s+(?:ones?|websites?|sites?|apps?)\b)?/gi,
        gap,
      )
      .replace(
        /(?:[\s,]+(?:with|and|or|but|in|an?|the|not|to|into|be|is|look|feel|should|must|needs?|more|less|very|really))*[\s,]*\u0000(?:[\s,]+(?:instead|please|now|and|or|but))*(?=[\s?]*$)/gi,
        "",
      )
      .replace(/^\s*\u0000(?:[\s,&/]|\b(?:and|or|but|instead)\b)*/i, "")
      // "A sleek iOS app" becomes "an iOS app".
      .replace(
        /\b(a)n?\s+\u0000\s*(?=(\p{L}))/giu,
        (_, a: string, next: string) => a + (/[aeio]/i.test(next) ? "n " : " "),
      )
      .replace(/\u0000/g, " ")
      .replace(/\s+/g, " ")
      .replace(/\s+(?=[,?])/g, "")
      .trim()
  );
}
