import type { Span } from "./types";

export type Segment = { location: number; text: string };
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
export function label(kind: string, n: number) {
  if (kind.startsWith("audio"))
    return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
  if (kind === "application/pdf") return "Page " + n;
  return kind.startsWith("image") ? "Image · ~" + n + "% from top" : "Text";
}
export const typed = (text: string): Part => ({
  name: "Typed message",
  kind: "text/plain",
  segments: [{ location: 0, text }],
});
export const join = (parts: Part[]) =>
  parts.flatMap((p) => p.segments.map((s) => s.text)).join("\n");

// Where each quote came from. Offsets are code points into join(parts).
export function locate(parts: Part[], evidence: Span[]) {
  let offset = 0;
  return parts
    .flatMap((p) =>
      p.segments
        .filter((s) => {
          const start = offset;
          offset += Array.from(s.text).length + 1;
          return evidence.some((e) => e.start < offset && e.end > start);
        })
        .map((s) => {
          const place = label(p.kind, s.location);
          if (parts.length === 1) return place;
          return place === "Text" ? p.name : p.name + " · " + place;
        }),
    )
    .join(", ");
}
