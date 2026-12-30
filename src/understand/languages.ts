import type { Category, Claim, Span } from "../types";
import { nativeCondition, nativeTentative } from "./multilingual";

export const multilingualMarker =
  /[\p{Script=Devanagari}\p{Script=Gujarati}\p{Script=Bengali}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Gurmukhi}\p{Script=Arabic}\p{Script=Han}\p{Script=Cyrillic}\p{Script=Thai}\p{Script=Hangul}]|\b(?:mujhe|hamein|humko|chahiye|chahie|chahiy[eé]|nahin?|nako|aadhich|pahije|shayad|lekin|jodna|jodo|dikhana|samaan)\b/iu;
export const localLanguageWarning =
  "Some multilingual wording needs review. Use Gemini review with consent or clarify the highlighted passages.";

// Small offline vocabulary. Unrecognised clauses require human interpretation.
const rules: [
  RegExp,
  Category,
  string | ((match: RegExpMatchArray) => string),
][] = [
  [
    /^(?:payment gateway|पेमेंट गेटवे|भुगतान गेटवे)\s+(?:nahi[n]? chahiye|नहीं चाहिए|नको(?: आहे)?|nako)$/iu,
    "Exclusion",
    "No payment gateway",
  ],
  [
    /^(?:(?:mujhe|humein?|hamein|humko|मुझे|हमें|मला|aamhala)\s+)?(?:(?:ek|एक)\s+)?(?:website|site|वेबसाइट|वेबसाईट)\s+(?:chahiye|chahie|chahiy[eé]|चाहिए|हवी(?: आहे)?|पाहिजे|pahije)$/iu,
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
  [
    /^(?:login|लॉगिन)\s+(?:nahin? chahiye|नहीं चाहिए|नको(?: आहे)?|nako)$/iu,
    "Exclusion",
    "No login",
  ],
  [
    /^(?:login|लॉगिन)\s+(?:jod(?:o|na hai)|add kar(?:o|na hai)|जोड़(?:ो|ना है)|जोडा|जोडायचे आहे|ॲड करा)$/iu,
    "Feature",
    "Add login",
  ],
  [
    /^(?:contact form|कॉन्टॅक्ट फॉर्म|संपर्क फ़ॉर्म)\s+(?:chahiye|चाहिए|जोड़ो|जोड़ना है|जोडा|हवा(?: आहे)?)$/iu,
    "Feature",
    "Add a contact form",
  ],
  [
    /^(?:माझ्याकडे आधीपासून (?:website|वेबसाइट|वेबसाईट) आहे|mazyakade aadhich website aahe|मेरे पास पहले से (?:website|वेबसाइट) है|mere paas pehle se website hai)$/iu,
    "Context",
    "Existing website",
  ],
  [
    /^(?:फक्त )?(?:login|लॉगिन)(?:ची समस्या सोडवा|\s+की समस्या (?:ठीक करो|ठीक करें)|\s+ki problem fix karo)$/iu,
    "Feature",
    "Fix the login issue",
  ],
  [
    /^(?:(?:hamein|humein?|mujhe)\s+)?(?:site|website) pe (?:samaan|products?) dikhana hai$/iu,
    "Feature",
    "Display products on the website",
  ],
  [
    /^paise online lene ki zaroorat nahin?$/iu,
    "Exclusion",
    "No online payments",
  ],
  [
    /^(?:पहिल्या (?:रिलीजमध्ये|टप्प्यात)|पहली रिलीज़ में|first release mein)\s+(?:checkout|चेकआउट)\s+(?:नको|नहीं चाहिए|nahi chahiye)$/iu,
    "Exclusion",
    "No checkout in the first release",
  ],
  [
    /^(?:बजट|बजेट|budget)\s*(?:is\s+)?(₹\s*[\p{Nd}]+(?:[,.\s][\p{Nd}]+)*|[\p{Nd}]+(?:[,.][\p{Nd}]+)*\s+(?:रुपये|रुपए|रुपयांचा|rupaye))\s*(?:है|आहे|hai|aahe)?$/iu,
    "Budget",
    (match) => "Budget " + match[1],
  ],
];
export function mixedClaims(
  text: string,
  at: number,
  source: string,
  makeSpan: (s: string, i: number, q: string) => Span,
  stakeholderSuggestion = false,
): Claim[] | undefined {
  if (!multilingualMarker.test(text)) return;
  // Keep dependent clauses together so the evidence retains its conditions.
  const uncertain =
    stakeholderSuggestion ||
    nativeTentative.test(text) ||
    nativeCondition.test(text) ||
    /\?|\b(?:if|maybe|unless|soch rahe|unhone kaha)\b|सुचवले|ने कहा/iu.test(text);
  const chunks = text
    .split(
      /\s+(?:jisme|lekin|but|aur|जिसमें|लेकिन|और|पण|आणि|ज्यात)\s+|(?<!\p{Nd}),\s*|,(?!\p{Nd})\s*/iu,
    )
    .filter(Boolean);
  let cursor = 0;
  return chunks.flatMap((chunk) => {
    const quote = chunk.trim();
    if (!quote) return [];
    const i = text.indexOf(quote, cursor);
    cursor = i + quote.length;
    const wording = quote.replace(/\?$/, "");
    const rule = rules.find(([re]) => re.test(wording));
    const clear = !!rule && !uncertain;
    const render = rule?.[2];
    return [
      {
        id: "",
        category: rule?.[1] ?? "Scope",
        value:
          typeof render === "function"
            ? render(wording.match(rule![0])!)
            : (render ?? quote),
        status: clear ? "Confirmed" : "Unclear",
        reason: clear
          ? ""
          : uncertain
            ? "The wording is conditional, tentative or attributed to another stakeholder."
            : "The local engine could not confidently interpret this multilingual passage.",
        evidence: [
          uncertain
            ? makeSpan(source, at, text)
            : makeSpan(source, at + i, quote),
        ],
      } as Claim,
    ];
  });
}
