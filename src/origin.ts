import type { Span } from "./types";
import { speakerLines, speakerPrefix } from "./understand/speakers";

export type Segment = {
  location: number | null;
  text: string;
  section?: string;
  speakerLabel?: string;
  channel?: "speech" | "frame-text";
};
// One piece of the request: the typed message or a reviewed attachment.
export type Part = { name: string; kind: string; segments: Segment[] };

export const word =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const kinds = new Map([
  ["txt", "text/plain"],
  ["md", "text/plain"],
  ["docx", word],
  ["pdf", "application/pdf"],
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["webp", "image/webp"],
  ["mp3", "audio/mpeg"],
  ["m4a", "audio/mp4"],
  ["mp4", "video/mp4"],
  ["wav", "audio/wav"],
  ["ogg", "audio/ogg"],
  ["opus", "audio/ogg"],
  ["webm", "audio/webm"],
]);
const documents = ["txt", "md", "docx", "pdf"];
export const accept = (cloud: boolean) =>
  (cloud ? [...kinds.keys()] : documents).map((e) => "." + e).join(",");

// Browsers disagree on types (.m4a is audio/x-m4a in Edge, .webm is video/webm,
// .docx can be blank), so the extension decides. Recordings have no extension.
export function kindOf(name: string, type: string) {
  const known = kinds.get(name.split(".").at(-1)!.toLowerCase());
  const plain = type.split(";")[0];
  return known ?? ([...kinds.values()].includes(plain) ? plain : "");
}
export function label(kind: string, n: number | null) {
  if (n === null)
    return /^(audio|video)\//.test(kind)
      ? "Time unavailable"
      : "Location unavailable";
  if (/^(audio|video)\//.test(kind))
    return (
      Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0")
    );
  if (kind === "application/pdf") return "Page " + n;
  return kind.startsWith("image") ? "Image · ~" + n + "% from top" : "Text";
}
export const typed = (text: string): Part => ({
  name: "Typed message",
  kind: "text/plain",
  segments: [{ location: 0, text }],
});
// Transcription can split a spoken sentence between segments. Rejoin it with a
// space so it is read whole. Separators stay one character, so offsets hold.
const dangling =
  /\b(?:a|an|the|to|and|or|but|of|for|with|like|my|our|is|are|in|on|at|by|from|so|because)$/i;
const ended = /[.!?…:;]["”'’)]*$/;
const segmentText = ({ speakerLabel, text }: Segment) =>
  speakerLabel && !speakerPrefix.test(text) ? speakerLabel + ": " + text : text;
function flow({ kind, segments }: Part) {
  const rendered = segments.map(segmentText);
  const lines = rendered.map((text) => text.trimEnd());
  const punctuated = lines.some((l) => ended.test(l));
  return rendered
    .map((text, i) => {
      if (!i) return text;
      const runsOn =
        /^(audio|video)\//.test(kind) &&
        segments[i - 1].channel !== "frame-text" &&
        segments[i].channel !== "frame-text" &&
        !speakerPrefix.test(text) &&
        !ended.test(lines[i - 1]) &&
        (dangling.test(lines[i - 1]) || (punctuated && /^\p{Ll}/u.test(text)));
      return (runsOn ? " " : "\n") + text;
    })
    .join("");
}
export const join = (parts: Part[]) =>
  parts
    .filter((p) => p.segments.length)
    .map(flow)
    .join("\n");

// Code-point offsets into join(parts). Never infer an end time from the next cue.
export function traceEvidence(parts: Part[], evidence: Span[]) {
  const source = Array.from(join(parts));
  const valid = evidence.filter(
    ({ start, end, quote }) =>
      Number.isInteger(start) &&
      Number.isInteger(end) &&
      start >= 0 &&
      end > start &&
      end <= source.length &&
      source.slice(start, end).join("") === quote,
  );
  let offset = 0;
  return parts.flatMap((part, partIndex) => {
    const modality = part.kind.startsWith("video/")
      ? "video"
      : part.kind.startsWith("audio/")
        ? "audio"
        : part.kind.startsWith("image/")
          ? "image"
          : part.kind === "application/pdf"
            ? "pdf"
            : part.kind === word
              ? "document"
              : "text";
    return part.segments.flatMap((segment, segmentIndex) => {
      const start = offset;
      const text = segmentText(segment);
      const end = start + Array.from(text).length;
      offset = end + 1;
      const hits = valid.filter(
        (quote) => quote.start < end && quote.end > start,
      );
      if (!hits.length || start === end) return [];
      const attribution = [...text.matchAll(speakerLines)];
      const speakerLabel =
        attribution.length === 1 && attribution[0].index === 0
          ? attribution[0][1]
          : undefined;
      return [
        {
          partIndex,
          segmentIndex,
          name: part.name,
          kind: part.kind,
          modality,
          location: segment.location,
          section: segment.section,
          channel: segment.channel,
          speakerLabel,
          sourceRange: { start, end },
          ranges: hits.map((quote) => ({
            start: Math.max(start, quote.start) - start,
            end: Math.min(end, quote.end) - start,
          })),
        },
      ];
    });
  });
}
export function locate(parts: Part[], evidence: Span[]) {
  const places = traceEvidence(parts, evidence).map((segment) => {
    const place =
      segment.section ??
      (segment.kind === word ? "Text" : label(segment.kind, segment.location));
    return [
      segment.name,
      place === "Text" ? undefined : place,
      segment.speakerLabel,
      segment.channel === "frame-text"
        ? "Frame text"
        : segment.channel === "speech"
          ? "Speech"
          : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
  });
  return [...new Set(places)].join(", ");
}
