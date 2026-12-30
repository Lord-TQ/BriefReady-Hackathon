import type { Category, Claim, Span } from "../types";
// Small offline vocabulary. Unrecognised clauses require human interpretation.
const rules: [RegExp, Category, string][] = [
  [/^payment gateway nahi chahiye$/i, "Exclusion", "No payment gateway"],
  [
    /^(?:(?:mujhe|hume|मुझे|मला)\s+)?(?:(?:ek|एक)\s+)?(?:website|वेबसाइट|वेबसाईट)\s+(?:chahiye|chahie|चाहिए|हवी(?: आहे)?)$/iu,
    "Deliverable",
    "Website",
  ],
  [
    /^(?:products?|प्रोडक्ट्स|उत्पाद|उत्पादने)\s+(?:dikhe|dikhen|dikhana hai|दिखें|दिखाने हैं|दिसावीत)$/iu,
    "Feature",
    "Display products",
  ],
  [
    /^(?:online|ऑनलाइन|ऑनलाईन)\s+(?:payments?|पेमेंट|भुगतान)\s+(?:nahi chahiye|नहीं चाहिए|नको(?: आहे)?)$/iu,
    "Exclusion",
    "No online payments",
  ],
  [/^(?:login|लॉगिन)\s+(?:chahiye|चाहिए|हवे|हवं)$/iu, "Feature", "Login"],
];
export function mixedClaims(
  text: string,
  at: number,
  source: string,
  makeSpan: (s: string, i: number, q: string) => Span,
): Claim[] | undefined {
  if (!/\b(?:chahiye|chahie)\b|चाहिए|हवी|दिसावीत|नको|हवे|हवं|दिखें/iu.test(text))
    return;
  const chunks = text
    .split(/\s+(?:jisme|lekin|but|aur|जिसमें|लेकिन|और|पण|आणि|ज्यात)\s+|[,।]\s*/iu)
    .filter(Boolean);
  if (!chunks.some((chunk) => rules.some(([re]) => re.test(chunk.trim()))))
    return;
  const uncertain =
    /[?]|\b(?:if|maybe|shayad|agar|unless)\b|शायद|अगर|कदाचित|जर\s/iu.test(text);
  let cursor = 0;
  return chunks.flatMap((chunk) => {
    const quote = chunk.trim();
    if (!quote) return [];
    const i = text.indexOf(quote, cursor);
    cursor = i + quote.length;
    const rule = rules.find(([re]) => re.test(quote));
    const clear = !!rule && !uncertain;
    return [
      {
        id: "",
        category: rule?.[1] ?? "Scope",
        value: rule?.[2] ?? quote,
        status: clear ? "Confirmed" : "Unclear",
        reason: clear ? "" : "The wording needs confirmation.",
        evidence: [makeSpan(source, at + i, quote)],
      } as Claim,
    ];
  });
}
