import {
  accept,
  join,
  kindOf,
  label,
  word,
  type Part,
  type Segment,
} from "./origin";

// Leaves room for retries within the server's ten transcriptions per minute.
const most = 4;
type Item = Part & { id: number; file: File; cloud: boolean; error: string };

async function pdfText(file: File) {
  const pdf = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    if (doc.numPages > 30)
      throw new Error("Select a PDF of 30 pages or fewer.");
    const segments: Segment[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
        )
        .join("")
        .trim();
      if (!text) return [];
      segments.push({ location: i, text });
    }
    return segments;
  } finally {
    await task.destroy();
  }
}
async function wordText(file: File) {
  const { default: mammoth } = await import("mammoth");
  const { value } = await mammoth.convertToHtml({
    arrayBuffer: await file.arrayBuffer(),
  });
  const { body } = new DOMParser().parseFromString(value, "text/html");
  const blocks = "p,h1,h2,h3,h4,h5,h6,li,br";
  for (const el of body.querySelectorAll(blocks + ",tr,td,th")) {
    // A table row stays on one line, so "Launch" keeps its date.
    const cell = el.closest("td,th");
    const inline =
      cell && (el === cell || cell.querySelectorAll(blocks).length < 2);
    el.before(inline ? " " : "\n");
    el.after(inline ? " " : "\n");
  }
  return body
    .textContent!.replace(/[^\S\n]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}
async function read(
  file: File,
  kind: string,
  available: boolean,
): Promise<Partial<Item>> {
  if (file.size > 8 * 1024 * 1024 || !file.size)
    return { error: "Choose a non-empty file up to 8 MB." };
  if (!kind)
    return {
      error:
        "Unsupported format. Save documents as DOCX or PDF, images as PNG or JPG, and audio as MP3 or M4A.",
    };
  try {
    if (kind === "text/plain") {
      if (file.size > 50000) return { error: "Choose a shorter text file." };
      const text = await file.text();
      return text.trim()
        ? { segments: [{ location: 0, text }] }
        : { error: "This file has no text." };
    }
    if (kind === word) {
      const text = await wordText(file);
      return text
        ? { segments: [{ location: 0, text }] }
        : { error: "No text in this document. Attach its images instead." };
    }
    if (kind === "application/pdf") {
      const segments = await pdfText(file);
      if (segments.length) return { segments };
      return {
        cloud: available,
        error:
          "One or more pages lack a text layer. " +
          (available
            ? "Send the whole document to Gemini or choose a text PDF."
            : "Choose a text PDF."),
      };
    }
  } catch {
    return {
      error:
        "Cannot read this file. Check its format and password. PDFs can have up to 30 pages.",
    };
  }
  return available
    ? { cloud: true }
    : { error: "Audio and images need a Gemini key on the server." };
}
async function transcribe(item: Item): Promise<Partial<Item>> {
  const failed = "Could not transcribe. Check the file and connection.";
  try {
    const r = await fetch("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": item.kind, "X-Upload-Consent": "yes" },
      body: item.file,
    });
    if (r.ok) return { segments: await r.json(), error: "" };
    if (r.status === 429)
      return { error: "Transcription limit reached. Retry in a minute." };
    return { error: (await r.json().catch(() => null))?.error || failed };
  } catch {
    return { error: failed };
  }
}

