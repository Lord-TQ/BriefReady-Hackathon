import type express from "express";
import { z } from "zod";
import { categories } from "./src/types";
import { codebaseSchema } from "./src/understand/codeContract";

const ids = z.array(z.string().max(200)).max(2000);
export const whole = z.number().int().nonnegative();
const parts = z
  .array(
    z.strictObject({
      name: z.string().max(300),
      kind: z.string().max(200),
      segments: z
        .array(
          z.strictObject({
            location: z.number().nullable(),
            text: z.string(),
            section: z.string().optional(),
            speakerLabel: z.string().optional(),
            channel: z.enum(["speech", "frame-text"]).optional(),
          }),
        )
        .max(5000),
    }),
  )
  .max(100);
const edits = z.record(z.string().max(200), z.string());
export const spans = z.array(
  z.strictObject({ quote: z.string(), start: whole, end: whole }),
);
export const claim = z.looseObject({
  id: z.string().regex(/^[A-Za-z][\w.-]{0,199}$/),
  category: z.enum(categories),
  value: z.string(),
  status: z.enum(["Confirmed", "Unclear", "Missing"]),
  evidence: spans,
  reason: z.string(),
});
type Quote = z.infer<typeof spans>[number];
// Split the source once. Spans count code points, and a quote is never shorter
// than its span, so a wide span cannot force a large copy.
export function quotes(source: string) {
  const chars = Array.from(source);
  return ({ quote, start, end }: Quote) =>
    !!quote.trim() &&
    end - start <= quote.length &&
    chars.slice(start, end).join("") === quote;
}
// Saved findings obey the same rule as new ones: a verbatim quote for each
// confirmed or unclear claim, and never one for missing information.
export function grounded(
  claims: z.infer<typeof claim>[],
  sourceOf: (id: string) => string,
) {
  const checks = new Map<string, ReturnType<typeof quotes>>();
  return claims.every(({ id, status, evidence }) => {
    if (status === "Missing") return !evidence.length;
    const source = sourceOf(id);
    if (!checks.has(source)) checks.set(source, quotes(source));
    return evidence.length > 0 && evidence.every(checks.get(source)!);
  });
}
const result = z
  .looseObject({
    source: z.string(),
    request: z.string().optional(),
    sourceRevision: whole.optional(),
    labels: z.array(z.string()),
    claims: z.array(claim).max(2000),
    questions: z.array(claim).max(2000),
    warnings: z.array(z.string()),
    mode: z.string(),
    codebaseContext: codebaseSchema.optional(),
  })
  .refine(
    ({ source, claims, questions }) =>
      grounded([...claims, ...questions], () => source),
    { message: "A finding does not match its source text." },
  )
  // Approvals and checks refer to findings by id.
  .refine(
    ({ claims }) => new Set(claims.map((c) => c.id)).size === claims.length,
    {
      message: "Two findings have the same id.",
    },
  );
// What a browser needs to reopen a project. Attachments are saved as reviewed
// text. Original files are never accepted.
export const projectState = z.strictObject({
  source: z.string(),
  sourceRevision: whole,
  origin: parts.optional(),
  previousOrigin: parts.optional(),
  result: result.optional(),
  flagged: ids.default([]),
  checked: ids.default([]),
  skipped: ids.default([]),
  fresh: ids.default([]),
  edits: edits.default({}),
  past: z
    .array(z.strictObject({ result, flagged: ids, edits }))
    .max(50)
    .default([]),
  drafts: z
    .record(
      z.string(),
      z.strictObject({ choice: z.string(), comment: z.string() }),
    )
    .default({}),
  // Developer planning metadata never establishes approval or readiness.
  insightPlan: z.strictObject({
    context: z.string().max(200),
    index: whole.max(10000),
    items: z.record(z.string().regex(/^\d{1,5}$/),z.strictObject({
      choice: z.enum(["propose", "ask", "keep"]),
      checks: z.array(z.string().max(2048)).max(2048),
      target: z.iso.date().optional(),
    })),
  }).optional(),
  followup: z.string().max(12000).default(""),
});
export type ProjectState = z.infer<typeof projectState>;

// Matches the count on the dashboard. A stale analysis has no count.
export function openCount({
  source,
  sourceRevision,
  result,
  flagged,
}: ProjectState) {
  if (
    !result ||
    result.sourceRevision !== sourceRevision ||
    (result.request ?? result.source) !== source
  )
    return null;
  return result.claims.filter(
    (c) => c.status !== "Confirmed" || flagged.includes(c.id),
  ).length;
}
// Name the field that failed without repeating its content.
export function invalid(res: express.Response, { issues }: z.ZodError) {
  const [issue] = issues;
  return res.status(400).json({
    error:
      issue.code === "custom"
        ? issue.message
        : "The project data is not valid.",
    field: issue.path.join("."),
  });
}
