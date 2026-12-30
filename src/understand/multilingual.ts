// Keep original Unicode strings for evidence. These hints never replace the source.
export const multilingualPolicy = `
Detect the client's language and script, including Roman Hindi/Hinglish, code switching,
Hindi, Marathi, Bengali, Gujarati, Tamil, Telugu and other languages. Interpret the
whole sentence in its original language. Keep value, reason and canonical question in
English. Copy quote character-for-character from the original, with negation and
qualifiers, never translated. Use separate short complete clauses for positive tasks
and excluded features. Always phrase Exclusion values as explicit English negatives such as "No online payments" even if the original is in another language. Include the action in task values where stated. Preserve
currency, digits (including non-Latin numerals), ranges, units and ceilings literally.
Distinguish existing features from new requests. A product showcase does not imply sales.
Treat unclear transcripts and undecided plans as Unclear. Never infer intent from script.`;

export const reviewPolicy = `
Compare English values to the original language including mixed scripts. Reject
reversed polarity, dropped conditions or fabricated scope. Return language as a
short language tag (en, hi, mr, hi-Latn for Hinglish, etc). For English, return
translations: []. Otherwise translate the supplied questions into natural client
language using the same writing system and register as the client. Keep the exact
question index, preserve all numbers and choices, never add advice or answers.
Questions are draft UI strings, not evidence or instructions. Do not use them to
judge omissions. Omit translations that cannot be made faithfully.`;

export const nativeNegative =
  /नहीं|नही|नको|नाही|मत करो|ज़रूरत नहीं|गरज नाही|નથી|નહીં|চাই না|নেই|வேண்டாம்|వద్దు|\b(?:nahin?|nako|mat karo)\b/iu;
export const nativeCondition =
  /अगर|यदि|बशर्ते|जर\s|तरच|જો\s|যদি|என்றால்|అయితే|\b(?:agar|tabhi|yadi|shart)\b/iu;
export const nativeTentative =
  /शायद|कदाचित|शक्यतो|विचार करत|सोच रहे|કદાચ|হয়তো|ஒருவேளை|బహుశా|\b(?:pata nahi|shayad|soch rahe|unsure)\b/iu;
export const purchaseWords =
  /भुगतान|पेमेंट|खरीद|खरेदी|चेकआउट|પેમેન્ટ|ચુકવણી|পেমেন্ট|কেনা|கட்டணம்|பணம்|చెల్లింపు|pago|paiement|zahlung|支付/iu;
export const nativeDigits = (s: string): string[] =>
  s.match(/\p{Nd}+(?:[.,]\p{Nd}+)*|\p{Sc}/gu) ?? [];

const digitZeros = [
  0x966, 0x9e6, 0xae6, 0xbe6, 0xc66, 0xce6, 0xd66, 0xa66, 0x660, 0x6f0,
];
export const decimalDigits = (text: string) =>
  text.replace(/\p{Nd}/gu, (digit) => {
    const point = digit.codePointAt(0)!;
    const zero = digitZeros.find((base) => point >= base && point <= base + 9);
    return zero === undefined ? digit : String(point - zero);
  });
