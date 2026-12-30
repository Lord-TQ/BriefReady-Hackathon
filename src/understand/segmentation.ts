import type { Claim, Result, Span } from "../types";
import { requestLimit } from "./inputQuality";

export const singlePassLimit = 12_000;
const context = 500;
const core = singlePassLimit - 2 * context;

type RequestWindow = {
  text: string;
  codePointOffset: number;
  coreStart: number;
  coreEnd: number;
};
export class InputSegmentationError extends Error {}

const safeBoundary = (source: string, offset: number) =>
  /[\uDC00-\uDFFF]/u.test(source[offset] ?? "") ? offset - 1 : offset;

export function requestWindows(source: string): RequestWindow[] {
  if (source.length > requestLimit)
    throw new InputSegmentationError("The request exceeds 24,000 characters.");
  if (source.length <= singlePassLimit)
    return [
      {
        text: source,
        codePointOffset: 0,
        coreStart: 0,
        coreEnd: Array.from(source).length,
      },
    ];
  const windows: RequestWindow[] = [];
  let start = 0;
  while (start < source.length) {
    const max = Math.min(start + core, source.length);
    // Prefer a sentence or section boundary near the end of the current window.
    const tail = Math.max(start, max - 2_000);
    const candidates = [
      ...source.slice(tail, max).matchAll(/(?:[.!?।]\s+|\n+)/gu),
    ];
    const boundary = candidates.at(-1);
    if (!boundary && max < source.length)
      throw new InputSegmentationError(
        "Add a sentence or paragraph break to the long unbroken section before using Gemini.",
      );
    const end = safeBoundary(
      source,
      max === source.length || !boundary
        ? max
        : tail + boundary.index! + boundary[0].length,
    );
    const left = safeBoundary(source, Math.max(0, start - context));
    const right = safeBoundary(
      source,
      Math.min(source.length, end + context, left + singlePassLimit),
    );
    windows.push({
      text: source.slice(left, right),
      codePointOffset: Array.from(source.slice(0, left)).length,
      coreStart: Array.from(source.slice(left, start)).length,
      coreEnd: Array.from(source.slice(left, end)).length,
    });
    start = end;
    if (windows.length === 3 && start < source.length)
      throw new InputSegmentationError(
        "This request needs more than three sections. Shorten or split it before using Gemini.",
      );
  }
  return windows;
}

export function mergeWindows(windows: RequestWindow[], responses: Result[]) {
  const claims: Claim[] = [];
  const diagnostics: NonNullable<Result["extractionDiagnostics"]> = [];
  const warnings: string[] = [];
  responses.forEach((response, index) => {
    const { codePointOffset: offset, coreStart, coreEnd } = windows[index];
    const shift = (quote: Span) => ({
      ...quote,
      start: quote.start + offset,
      end: quote.end + offset,
    });
    for (const original of response.claims) {
      if (
        original.status === "Missing" ||
        !original.evidence.some(
          ({ start, end }) => start < coreEnd && end > coreStart,
        )
      )
        continue;
      const { localizedQuestion: _discard, ...fields } = original;
      const claim = { ...fields, evidence: original.evidence.map(shift) };
      const duplicate = claims.findIndex(
        (candidate) =>
          candidate.category === claim.category &&
          candidate.value.trim().toLowerCase() ===
            claim.value.trim().toLowerCase() &&
          candidate.evidence.some((a) =>
            claim.evidence.some((b) => a.start < b.end && b.start < a.end),
          ),
      );
      if (duplicate < 0) claims.push(claim);
      else if (claim.status === "Unclear") claims[duplicate] = claim;
    }
    warnings.push(...response.warnings);
    diagnostics.push(
      ...(response.extractionDiagnostics ?? []).map((diagnostic) => ({
        ...diagnostic,
        segment: index + 1,
        sourceLocations: diagnostic.sourceLocations.map(shift),
      })),
    );
  });
  return { claims, diagnostics, warnings };
}

export class SegmentedAnalysisError extends Error {
  constructor(
    readonly completed: number,
    readonly total: number,
    cause: unknown,
  ) {
    super(
      "Gemini completed " +
        completed +
        " of " +
        total +
        " sections. Retry the request, shorten it, or use local rules.",
      { cause },
    );
    this.name = "SegmentedAnalysisError";
  }
}
