import type { Span } from "./types";

export type Segment = { location: number | null; text: string; section?: string };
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
  if (n === null) return kind.startsWith("audio") ? "Time unavailable" : "Location unavailable";
  if (kind.startsWith("audio"))
    return Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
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
function flow({ kind, segments }: Part) {
  const lines = segments.map((s) => s.text.trimEnd());
  const punctuated = lines.some((l) => ended.test(l));
  return segments
    .map(({ text }, i) => {
      if (!i) return text;
      const runsOn =
        kind.startsWith("audio") &&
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
 const source=Array.from(join(parts));
 const valid=evidence.filter(e=>Number.isInteger(e.start)&&Number.isInteger(e.end)&&
 e.start>=0&&e.end>e.start&&e.end<=source.length&&source.slice(e.start,e.end).join("")===e.quote);
 let offset=0;
 return parts.flatMap((p,partIndex)=>{
 const modality=p.kind.startsWith("audio/")?"audio":p.kind.startsWith("image/")?"image":
 p.kind==="application/pdf"?"pdf":p.kind===word?"document":"text";
 return p.segments.flatMap((segment,segmentIndex)=>{
 const start=offset,end=start+Array.from(segment.text).length;
 offset=end+1;
 const hits=valid.filter(e=>e.start<end&&e.end>start);
 if(!hits.length||start===end)return [];
 return [{partIndex,segmentIndex,name:p.name,kind:p.kind,modality,location:segment.location,section:segment.section,
 ranges:hits.map(e=>({start:Math.max(start,e.start)-start,end:Math.min(end,e.end)-start}))}];
 });
 });
}
export function locate(parts: Part[], evidence: Span[]) {
 return traceEvidence(parts,evidence).map(s=>{
 const place=s.section ?? (s.kind===word ? "Text" : label(s.kind,s.location));
 if(parts.length===1)return place;
 return place==="Text"?s.name:s.name+" · "+place;
 }).join(", ");
}
