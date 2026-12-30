import { z } from "zod";
import {
  geminiMetrics,
  requestGemini,
  semantic,
  type GeminiMetrics,
} from "../../gemini";
import { span } from "../../src/extract";
import { analyse } from "../../src/pipeline";
import { categories, type Result } from "../../src/types";
import { understand } from "../../src/understand/workItems";
import type { BenchmarkCase } from "./cases";
import { scoreCase, summarize, type ScoreRow } from "./score";

const rawSchema = z
  .array(
    z.object({
      category: z.enum(categories),
      status: z.enum(["Confirmed", "Unclear"]),
      value: z.string(),
      quote: z.string(),
      reason: z.string().default(""),
      question: z.string().optional(),
    }),
  )
  .max(100);

export function rawResult(source: string, response: unknown): Result {
  const claims = rawSchema.parse(response).map(({ quote, ...item }, index) => {
    const start = quote.trim() ? source.indexOf(quote) : -1;
    const evidence =
      start >= 0 && start === source.lastIndexOf(quote)
        ? span(source, start, quote)
        : { quote, start: -1, end: -1 };
    return { ...item, id: "raw-" + index, evidence: [evidence] };
  });
  return {
    source,
    claims,
    labels: [],
    questions: [],
    warnings: [],
    mode: "Gemini first pass",
    ...understand(source, claims),
  };
}

export async function compare(cases: BenchmarkCase[], call = requestGemini) {
  const local: ScoreRow[] = [];
  const raw: ScoreRow[] = [];
  const hybrid: ScoreRow[] = [];
  const providerRequests: {
    id: string;
    stages: number;
    usage: GeminiMetrics;
  }[] = [];
  const failures: {
    id: string;
    stage: "first pass" | "verified" | "not attempted";
    error: string;
  }[] = [];
  let quotaReached = false;
  for (const item of cases) {
    const before = performance.now();
    const localResult = analyse(item.text);
    local.push(scoreCase(item, localResult, performance.now() - before));
    if (quotaReached) {
      failures.push({
        id: item.id,
        stage: "not attempted",
        error: "Provider quota reached earlier in the run.",
      });
      continue;
    }
    let first: { response: unknown; ms: number } | undefined;
    let stages = 0;
    const metrics = geminiMetrics();
    const started = performance.now();
    try {
      const checked = await semantic(item.text, async (...args) => {
        const firstStage = ++stages === 1;
        const response = await call(
          args[0],
          args[1],
          args[2],
          args[3],
          metrics,
        );
        if (firstStage) first = { response, ms: performance.now() - started };
        return response;
      });
      hybrid.push(scoreCase(item, checked, performance.now() - started));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Provider failed.";
      quotaReached = message === "Provider status 429";
      failures.push({ id: item.id, stage: "verified", error: message });
    }
    if (first) {
      try {
        raw.push(
          scoreCase(item, rawResult(item.text, first.response), first.ms),
        );
      } catch {
        failures.push({
          id: item.id,
          stage: "first pass",
          error: "Malformed candidate list.",
        });
      }
    }
    providerRequests.push({ id: item.id, stages, usage: metrics });
  }
  const common = hybrid
    .filter(({ id }) => raw.some((row) => row.id === id))
    .map(({ id }) => id);
  const onlyCommon = (rows: ScoreRow[]) =>
    rows.filter(({ id }) => common.includes(id));
  return {
    total: cases.length,
    completed: {
      local: local.length,
      firstPass: raw.length,
      verified: hybrid.length,
    },
    sameCases: {
      ids: common,
      local: summarize(onlyCommon(local)),
      firstPass: summarize(onlyCommon(raw)),
      verified: summarize(onlyCommon(hybrid)),
    },
    providerRequests,
    failures,
    rows: { local, firstPass: raw, verified: hybrid },
  };
}
