import type { Claim, Result } from "./types";

// Require language cues beyond currency, place names or a greeting like "Hi".
const devanagari = /(?=\p{L})\p{Script=Devanagari}/u;
const romanCues =
  /\b(?:mujhe|hamein|humko|chahiy?e|chahiyé|nahin?|nako|aadhich|pahije|shayad|lekin|jodna|jodo|dikhana|samaan|mera|meri|hamara|hamari|banani|banana hai|karna hai|kaun|kya|mala|majhya)\b/iu;

export function quizLanguage(source: string, detected?: string) {
  const native = devanagari.test(source);
  const roman = romanCues.test(source);
  const unsupportedTag =
    !native && !roman && /^(?:hi|hin|mr|mar)(?:-|$)/i.test(detected ?? "");
  const language = unsupportedTag ? "en" : detected;
  function clean(c: Claim): Claim {
    if (native) return c;
    const wrong = (text?: string) =>
      !!text && (devanagari.test(text) || (!roman && romanCues.test(text)));
    const badQuestion = wrong(c.question);
    const badTranslation =
      wrong(c.localizedQuestion) || (unsupportedTag && !!c.localizedQuestion);
    if (!badQuestion && !badTranslation) return c;
    const subject = wrong(c.value)
      ? c.evidence[0]?.quote || c.category
      : c.value;
    return {
      ...c,
      question: badQuestion
        ? "Could you clarify “" + subject.slice(0, 100) + "”?"
        : c.question,
      localizedQuestion: badTranslation ? undefined : c.localizedQuestion,
    };
  }
  return { language, clean };
}

// Saved responses can contain separate JSON copies of the same question.
export function cleanQuiz(result: Result): Result {
  const { language, clean } = quizLanguage(
    result.request ?? result.source,
    result.language,
  );
  const claims = result.claims.map(clean);
  const byId = new Map(claims.map((c) => [c.id, c]));
  return {
    ...result,
    language,
    claims,
    questions: result.questions.map((c) => byId.get(c.id) ?? clean(c)),
  };
}
