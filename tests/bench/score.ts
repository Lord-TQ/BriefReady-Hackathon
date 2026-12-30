import { anchored } from "../../src/extract";
import type { Claim, Result } from "../../src/types";
import type { BenchmarkCase, Expected } from "./cases";

export type Counts = { matched: number; predicted: number; expected: number };
type Finding = Pick<Claim, "category" | "value" | "evidence">;

// Assign at most one result to each label, including when alternate wordings overlap.
export function matchFindings(expected: Expected[], found: Finding[]) {
  const aliases = expected.map(({ alternatives }) =>
    alternatives.map((pattern) => new RegExp(pattern, "iu")),
  );
  const assigned = new Map<number, number>();
  function assign(candidate: number, seen: Set<number>): boolean {
    const finding = found[candidate];
    for (let label = 0; label < expected.length; label++) {
      if (
        seen.has(label) ||
        finding.category !== expected[label].category ||
        !aliases[label].some((pattern) => pattern.test(finding.value))
      )
        continue;
      seen.add(label);
      const existing = assigned.get(label);
      if (existing === undefined || assign(existing, seen)) {
        assigned.set(label, candidate);
        return true;
      }
    }
    return false;
  }
  found.forEach((_, index) => assign(index, new Set()));
  return {
    counts: {
      matched: assigned.size,
      expected: expected.length,
      predicted: found.length,
    },
    grounded: [...assigned].filter(([label, candidate]) =>
      found[candidate].evidence.some(({ quote }) =>
        quote.includes(expected[label].evidence),
      ),
    ).length,
  };
}

export function scoreCase(example: BenchmarkCase, result: Result, ms: number) {
  const quotes = result.claims.flatMap((claim) => claim.evidence);
  const confirmed = result.claims.filter(
    ({ status }) => status === "Confirmed",
  );
  const tasks = confirmed.filter(
    ({ category }) => category === "Deliverable" || category === "Feature",
  );
  const atomic = (result.workItems ?? []).flatMap((item) => {
    const claim = confirmed.find(({ id }) => id === item.claimId);
    return claim && item.status === "Confirmed"
      ? [
          {
            category: claim.category,
            value: item.task,
            evidence: item.evidence,
          },
        ]
      : [];
  });
  const intent = result.classification?.intents.map(({ label }) => label) ?? [];
  const work = matchFindings(example.workItems, atomic);
  const requirements = matchFindings(
    [...example.workItems, ...example.requirements],
    confirmed.filter(({ category }) => category !== "Exclusion"),
  );
  const exclusions = matchFindings(
    example.exclusions,
    confirmed.filter(({ category }) => category === "Exclusion"),
  );
  const uncertainty = matchFindings(
    example.uncertainties,
    result.claims.filter(({ status }) => status === "Unclear"),
  );
  return {
    id: example.id,
    ms,
    domain:
      (result.classification?.domains[0]?.label ?? "Unknown") ===
      example.domain,
    intent:
      JSON.stringify([...intent].sort()) ===
      JSON.stringify([...example.intents].sort()),
    task: work.counts,
    requirements: requirements.counts,
    exclusions: exclusions.counts,
    uncertainty: uncertainty.counts,
    anchoredQuotes: quotes.filter((quote) => anchored(example.text, quote))
      .length,
    totalQuotes: quotes.length,
    supportingQuotes:
      requirements.grounded + exclusions.grounded + uncertainty.grounded,
    expectedSupport:
      example.workItems.length +
      example.requirements.length +
      example.exclusions.length +
      example.uncertainties.length,
    observed: {
      domain: result.classification?.domains[0]?.label,
      intent,
      tasks: tasks.map(({ value }) => value),
    },
  };
}

export type ScoreRow = ReturnType<typeof scoreCase>;
export function summarize(rows: ScoreRow[]) {
  const score = (
    key: "task" | "requirements" | "exclusions" | "uncertainty",
  ) => {
    const [matches, predicted, expected] = rows.reduce(
      ([m, p, e], row) => [
        m + row[key].matched,
        p + row[key].predicted,
        e + row[key].expected,
      ],
      [0, 0, 0],
    );
    return { precision: [matches, predicted], recall: [matches, expected] };
  };
  const latency = rows.map(({ ms }) => ms).sort((a, b) => a - b);
  const percentile = (quantile: number) =>
    latency[Math.max(0, Math.ceil(latency.length * quantile) - 1)] ?? null;
  return {
    completed: rows.length,
    domain: [rows.filter(({ domain }) => domain).length, rows.length],
    exactIntentSet: [rows.filter(({ intent }) => intent).length, rows.length],
    workItems: score("task"),
    requirements: score("requirements"),
    exclusions: score("exclusions"),
    uncertainty: score("uncertainty"),
    anchoredQuotes: [
      rows.reduce((sum, row) => sum + row.anchoredQuotes, 0),
      rows.reduce((sum, row) => sum + row.totalQuotes, 0),
    ],
    supportingQuotes: [
      rows.reduce((sum, row) => sum + row.supportingQuotes, 0),
      rows.reduce((sum, row) => sum + row.expectedSupport, 0),
    ],
    latencyMs: { p50: percentile(0.5), p95: percentile(0.95) },
  };
}
