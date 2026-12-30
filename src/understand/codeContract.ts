import { z } from "zod";
import { vocabulary, features, statuses, topics } from "./features";
import { interpretation } from "./codeReview";
import { safePath, digest } from "./repository";
const count = z.number().int().nonnegative(),
  str = z.string(),
  hash = str.regex(/^[a-f0-9]{64}$/),
  path = str.refine(safePath);
const refs = z.array(str.regex(/^E[1-9]\d*$/)).max(10000);
const match = z.strictObject({
  file: path,
  score: count.max(100),
  reason: str,
  symbols: z.array(str),
  evidence: refs.min(1),
});
const fact = z.strictObject({
  id: str,
  file: path,
  line: count,
  endLine: count,
  origin: z.literal("observed"),
  strength: z.enum(["weak", "medium", "strong"]),
  explanation: str,
  kind: z.enum([
    "stack",
    "constraint",
    "configuration",
    "package",
    "module",
    "component",
    "page",
    "service",
    "controller",
    "model",
    "schema",
    "api",
    "authentication-reference",
    "authorization",
    "function",
    "integration",
    "call",
    "placeholder",
  ]),
  method: z.enum([
    "path",
    "source",
    "ast",
    "manifest",
    "lock",
    "configuration",
  ]),
  value: str.min(1).max(150),
  excerpt: str.min(1).max(140),
});
export const codebaseSchema = z
  .strictObject({
    version: z.literal(2),
    repository: z.strictObject({
      id: path,
      snapshot: hash,
      kind: z.enum(["local", "github", "zip"]),
    }),
    inventory: z.array(z.strictObject({ file: path, hash })).max(2000),
    testDirs: z.array(path),
    coverage: z.strictObject({
      entries: count,
      eligible: count,
      bytes: count,
      excluded: count,
      unsupported: count,
      unsafe: count,
      limited: count,
      unreadable: count,
      tests: count,
      reused: count,
      batches: count,
      partial: count,
      rejected: count,
      limits: z.strictObject({
        files: count,
        entries: count,
        bytes: count,
        perFile: count,
      }),
    }),
    inspectedFiles: count,
    bounded: z.boolean(),
    observed: z.array(fact).max(10000),
    technology: refs,
    api: refs,
    database: refs,
    constraints: refs,
    architecture: refs,
    features: z.array(
      z.strictObject({
        topic: z.enum(topics),
        status: z.enum(statuses),
        evidence: refs,
      }),
    ),
    request: str.max(24000),
    scope: str,
    intents: z.array(str),
    mappings: z.array(
      z.strictObject({
        topic: z.union([z.enum(topics), z.literal("lexical")]),
        matches: z.array(match).max(12),
      }),
    ),
    candidates: z.array(match),
    review: z.strictObject({
      status: z.enum([
        "local",
        "unavailable",
        "no-safe-excerpts",
        "budget",
        "unsupported",
        "review-failed",
        "reviewed",
      ]),
      metrics: z.strictObject({
        attempts: count,
        retries: count,
        failedAttempts: count,
        responsesWithUsage: count,
        promptTokens: count,
        outputTokens: count,
        totalTokens: count,
      }),
      interpretations: z.array(interpretation).max(12),
    }),
    changes: z
      .array(
        z.strictObject({
          action: z.enum(["Add", "Modify", "Remove", "Preserve"]),
          feature: str.min(1).max(80),
          source: z.strictObject({
            quote: str.min(1),
            start: count,
            end: count,
          }),
          requirementIds: z.array(str.max(200)).max(16),
          files: z.array(path).max(16),
          evidence: refs.max(16),
          grade: z.enum(["source-match", "indirect", "unknown", "no-match"]),
          reason: str,
          reviewRequired: z.literal(true),
          snapshot: hash,
        }),
      )
      .max(32)
      .optional(),
    imports: z
      .array(
        z.strictObject({
          from: path,
          to: path,
          line: count.positive(),
          evidence: str,
        }),
      )
      .max(2000)
      .optional(),
    warnings: z.array(str),
  })
  .refine((ctx) => {
    const files = new Set(ctx.inventory.map((x) => x.file));
    const byId = new Map(ctx.observed.map((x) => [x.id, x]));
    return (
      (ctx.changes ?? []).every(
        (c) =>
          c.snapshot === ctx.repository.snapshot &&
          Array.from(ctx.request)
            .slice(c.source.start, c.source.end)
            .join("") === c.source.quote &&
          c.source.end <= Array.from(ctx.request).length &&
          c.files.every((f) =>
            c.evidence.some((id) => byId.get(id)?.file === f),
          ) &&
          c.evidence.every((id) => c.files.includes(byId.get(id)?.file ?? "")),
      ) &&
      (ctx.imports ?? []).every(
        (i) =>
          files.has(i.to) &&
          byId.get(i.evidence)?.file === i.from &&
          byId.get(i.evidence)?.line === i.line &&
          byId.get(i.evidence)?.kind === "module",
      ) &&
      ctx.api.every((id) => byId.get(id)?.kind === "api") &&
      ctx.technology.every((id) => byId.get(id)?.kind === "stack") &&
      ctx.constraints.every((id) => byId.get(id)?.kind === "constraint") &&
      ctx.database.every((id) =>
        ["model", "schema"].includes(byId.get(id)?.kind ?? ""),
      ) &&
      files.size === ctx.inspectedFiles &&
      files.size === ctx.inventory.length &&
      digest(
        JSON.stringify({ inventory: ctx.inventory, testDirs: ctx.testDirs }),
      ) === ctx.repository.snapshot &&
      ctx.observed.every(
        (f, i) =>
          f.id === "E" + (i + 1) &&
          files.has(f.file) &&
          f.line === f.endLine &&
          (f.method === "path" ? f.line === 0 : f.line > 0),
      ) &&
      [
        ctx.technology,
        ctx.api,
        ctx.database,
        ctx.constraints,
        ctx.architecture,
      ].every((list) => list.every((id) => byId.has(id))) &&
      JSON.stringify(features(ctx.observed, ctx.bounded || !files.size)) ===
        JSON.stringify(ctx.features) &&
      [...ctx.candidates, ...ctx.mappings.flatMap((x) => x.matches)].every(
        (m) => m.evidence.every((id) => byId.get(id)?.file === m.file),
      ) &&
      ctx.review.interpretations.every(
        (x) =>
          ctx.review.status === "reviewed" &&
          byId.get(x.id)?.excerpt === x.quote &&
          vocabulary[x.topic].test(x.quote) &&
          ["authentication-reference", "call"].includes(
            byId.get(x.id)?.kind ?? "",
          ) ===
            (x.relation === "related-call") &&
          ctx.mappings.some(
            (m) =>
              m.topic === x.topic &&
              m.matches.some((r) => r.evidence.includes(x.id)),
          ),
      )
    );
  }, "Inconsistent snapshot or evidence references");
export type CodebaseContext = z.infer<typeof codebaseSchema>;
