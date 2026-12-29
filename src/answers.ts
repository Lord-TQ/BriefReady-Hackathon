const voice = (s: string) =>
  s
    .replace(/^(?:i|we)(?:['’]ll| will| can)\b/i, "Client will")
    .replace(/^you(?:['’]ll| will| can)?\b/i, "Freelancer will");
const yes =
  /^(?:yes|yep|yeah|sure|correct|confirmed|please do)(?:,? please)?[.!\s]*$/i;
const no = /^(?:no|nope|not needed|no thanks?)[.!\s]*$/i;

// Why an answer cannot be confirmed yet, with the question that would settle it.
function doubt(c: Claim, answer: string): [string, string?] | undefined {
  if (injection.test(answer))
    return ["The answer contains instruction-like text."];
  if (
    tentative.test(answer) ||
    /\b(?:not sure|don['’]?t know|no idea|you (?:decide|choose)|whatever|anything)\b/i.test(
      answer,
    )
  )
    return ["The client has not decided yet."];
  if (c.category === "Timeline" && calendar(answer) === undefined)
    return [
      "The answer has no exact calendar date.",
      "What exact date, including the year, should we plan for?",
    ];
  if (c.category === "Budget" && !money(answer).some((m) => m.currency))
    return [
      "The answer has no exact amount and currency.",
      "What amount and currency are approved?",
    ];
  if ((yes.test(answer) || no.test(answer)) && !closed(c.question ?? ""))
    return ["The answer does not settle the question."];
  const left = answer.replace(new RegExp(vague.source, "gi"), "");
  if (!/[\p{L}\p{N}]{3}/u.test(left) && left !== answer)
    return ["“" + answer + "” still needs a more precise definition."];
}

// Client answers join the evidence below the untouched request, so existing
// offsets stay valid and every answer can be traced to its own words.
export function applyAnswers(
  result: Result,
  claims: Claim[],
  list: Ask[],
  answers: Answers,
): Result {
  let source = result.source;
  let next = claims;
  for (const ask of list) {
    const answer = answers[ask.id]?.trim();
    const target = next.find((c) => c.id === ask.id);
    if (!answer || !target || target.status === "Confirmed") continue;
    source += "\n\nClient answer · " + ask.question + "\n";
    const at = source.length;
    source += answer;
    const quote = (text = answer, from = 0) => span(source, at + from, text);
    const problem = doubt(target, answer);
    const base = {
      ...target,
      status: "Confirmed" as Claim["status"],
      reason: "",
      question: "",
    };
    const label = target.status === "Missing" ? target.value + ": " : "";
    const siblings = next.filter(
      (c) => c.status !== "Confirmed" && c.question === target.question,
    );
    let made: Claim[];
    if (problem)
      made = [
        {
          ...target,
          status: "Unclear",
          value: target.status === "Missing" ? label + answer : target.value,
          reason: problem[0],
          question: problem[1] ?? target.question,
          evidence: [...target.evidence, quote()],
        },
      ];
    else if (closed(ask.question) && (yes.test(answer) || no.test(answer))) {
      const wanted = siblings.find((c) => c.category !== "Exclusion") ?? target;
      const refused = siblings.find((c) => c.category === "Exclusion");
      const keep = yes.test(answer) ? wanted : (refused ?? wanted);
      made = [
        {
          ...base,
          id: target.id,
          category: yes.test(answer) ? keep.category : "Exclusion",
          value:
            yes.test(answer) || refused
              ? keep.value
              : "Not included: " + keep.value,
          evidence: [...siblings.flatMap((c) => c.evidence), quote()],
        },
      ];
    } else if (
      target.value === "Site features" ||
      target.value === "File formats"
    ) {
      made = [...answer.matchAll(/[^,;\n]+/g)].flatMap((m, i) => {
        const text = m[0].trim().replace(/^(?:and|[-•*])\s+/i, "");
        if (!text) return [];
        return [
          {
            ...base,
            id: i ? target.id + "-" + (i + 1) : target.id,
            category: negative.test(text)
              ? ("Exclusion" as const)
              : target.value === "Site features"
                ? ("Feature" as const)
                : ("Deliverable" as const),
            value: text,
            evidence: [quote(text, m.index! + m[0].indexOf(text))],
          },
        ];
      });
    } else
      made = [
        {
          ...base,
          category:
            target.value === "Online sales"
              ? /\bonly browse|browse only|no\b|not\b/i.test(answer)
                ? "Exclusion"
                : "Feature"
              : target.category,
          value: ["Timeline", "Budget"].includes(target.category)
            ? answer
            : (label ||
                (target.category === "Design"
                  ? target.value + ": "
                  : target.value + " — ")) +
              (target.category === "Responsibility" ? voice(answer) : answer),
          evidence: [...target.evidence, quote()],
        },
      ];
    if (!made.length) continue;
    const drop = problem ? [target] : siblings;
    next = next.flatMap((c) =>
      c === target ? made : drop.includes(c) ? [] : [c],
    );
  }
  return {
    ...result,
    request: result.request ?? result.source,
    source,
    claims: next,
    questions: prioritise(next),
  };
}
