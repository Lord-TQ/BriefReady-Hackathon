import { injection } from "../extract";

export const requestLimit = 24_000;
// In MB. Gemini takes requests up to 20 MB, and encoding adds a third. So 12 MB
// of video becomes 16 MB.
export const fileLimit = (kind: string) => (kind === "video/mp4" ? 12 : 8);
export const unclearMarker = /\[unclear\]/i;

export type InputQualityIssue = {
  code:
    | "empty-request"
    | "request-too-long"
    | "vague-request"
    | "instruction-like-input"
    | "missing-attachment"
    | "unclear-input"
    | "empty-file"
    | "file-too-large"
    | "unsupported-format"
    | "unreadable-file";
  kind: "processing" | "interpretation";
  message: string;
};

export function assessInput(
  source: string,
  hasAttachments?: boolean,
): InputQualityIssue[] {
  if (!source.trim())
    return [
      {
        code: "empty-request",
        kind: "processing",
        message:
          "Enter a client request or attach material containing requirements.",
      },
    ];
  if (source.length > requestLimit)
    return [
      {
        code: "request-too-long",
        kind: "processing",
        message:
          "The request exceeds 24,000 characters. Shorten it or send one section at a time.",
      },
    ];
  const issues: InputQualityIssue[] = [];
  if (unclearMarker.test(source))
    issues.push({
      code: "unclear-input",
      kind: "processing",
      message:
        "Some text could not be read confidently. Review or replace the [unclear] passages.",
    });
  if (injection.test(source))
    issues.push({
      code: "instruction-like-input",
      kind: "processing",
      message:
        "The request contains text that attempts to direct the analysis. Compare any omitted work with the original.",
    });
  if (
    hasAttachments === false &&
    /\b(?:see|refer to|as shown in|check)\s+(?:the\s+)?attached\b/i.test(source)
  )
    issues.push({
      code: "missing-attachment",
      kind: "processing",
      message:
        "This request refers to an attachment. Add it or paste the relevant text.",
    });
  return issues;
}

export function assessFile(
  kind: string,
  bytes: number,
): InputQualityIssue | undefined {
  if (!bytes)
    return {
      code: "empty-file",
      kind: "processing",
      message: "Choose a non-empty file.",
    };
  if (bytes > fileLimit(kind) * 1024 * 1024)
    return {
      code: "file-too-large",
      kind: "processing",
      message: `Choose a file up to ${fileLimit(kind)} MB. The current file was not read.`,
    };
  if (!kind)
    return {
      code: "unsupported-format",
      kind: "processing",
      message:
        "Unsupported format. Save documents as DOCX or PDF, images as PNG or JPG, and audio as MP3 or M4A.",
    };
}

export function decodeTextFile(bytes: Uint8Array) {
  const [first, second] = bytes;
  const encoding =
    first === 0xff && second === 0xfe
      ? "utf-16le"
      : first === 0xfe && second === 0xff
        ? "utf-16be"
        : "utf-8";
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (/\x00|\uFFFD/u.test(text))
    throw new Error(
      "This text file contains damaged or unreadable characters.",
    );
  return text;
}
