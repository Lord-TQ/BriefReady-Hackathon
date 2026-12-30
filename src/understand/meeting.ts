import type { Span } from "../types";
import { injection, span, tentative } from "../extract";
import { isClientSpeaker, speakerLines } from "./speakers";

export type MeetingEvent = {
  kind:
    | "decision"
    | "proposal"
    | "rejection"
    | "tentative"
    | "question"
    | "correction"
    | "technical-context"
    | "casual"
    | "action-item"
    | "responsibility"
    | "discussion";
  speaker: string;
  speakerEvidence: Span;
  evidence: Span;
  owner?: string;
};

function classifyStatement(
  text: string,
  speaker: string,
): Pick<MeetingEvent, "kind" | "owner"> {
  const client = isClientSpeaker(speaker);
  if (
    /\?$/.test(text) ||
    /^(?:could|would|can|do|does|should|what|when|who|which|how)\b/i.test(text)
  )
    return { kind: "question" };
  if (tentative.test(text)) return { kind: "tentative" };
  if (
    /\b(?:i|we)\s+(?:approve|agree to|confirm|decided to|sign off on)\b/i.test(
      text,
    )
  )
    return { kind: client ? "decision" : "proposal" };
  if (
    /^(?:actually\b|correction\b|sorry[, ]|i meant\b|replace\b)|\binstead of\b/i.test(
      text,
    )
  )
    return { kind: "correction" };
  if (
    /^(?:no\b|reject\b|keep .* out\b|do not\b|exclude\b|skip\b|we reject\b)/i.test(
      text,
    )
  )
    return { kind: client ? "rejection" : "proposal" };
  const assignment = text
    .replace(/^action(?: item)?:\s*/i, "")
    .match(
      /^(I|we|client|developer|designer|project manager|[\p{Lu}][\p{L}'’-]+)\s+(will|to|must)\s+\S/u,
    );
  if (assignment)
    return {
      kind:
        assignment[2] === "to" || /^action(?: item)?:/i.test(text)
          ? "action-item"
          : "responsibility",
      owner: /^(?:i|we)$/i.test(assignment[1]) ? speaker : assignment[1],
    };
  if (/^(?:(?:we should|i suggest|let['’]s|recommend)\b|proposal:)/i.test(text))
    return { kind: "proposal" };
  if (
    /\b(?:our current|existing|already|currently|runs on|written in|deployed on)\b/i.test(
      text,
    )
  )
    return { kind: "technical-context" };
  if (
    /^(?:hi|hello|thanks|thank you|good morning|good afternoon|nice to meet|good to see)\b/i.test(
      text,
    )
  )
    return { kind: "casual" };
  return { kind: "discussion" };
}

// Use labels in the reviewed transcript. A label is evidence of attribution, not identity.
export function meetingEvents(source: string): MeetingEvent[] | undefined {
  const turns = [...source.matchAll(speakerLines)];
  if (new Set(turns.map((turn) => turn[1].toLowerCase())).size < 2) return;
  return turns.flatMap((turn, index) => {
    const speaker = turn[1];
    const label = turn[0].trimEnd();
    const begin = turn.index! + turn[0].length;
    const text = source.slice(begin, turns[index + 1]?.index);
    return [...text.matchAll(/(?:[^.!?;\n।]|\.(?=\p{Nd}))+(?:[?])?/gu)].flatMap(
      (sentence) => {
        const quote = sentence[0].trim();
        if (!quote || injection.test(quote)) return [];
        return [
          {
            ...classifyStatement(quote, speaker),
            speaker,
            speakerEvidence: span(source, turn.index!, label),
            evidence: span(
              source,
              begin + sentence.index! + sentence[0].indexOf(quote),
              quote,
            ),
          },
        ];
      },
    );
  });
}
