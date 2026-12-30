import assert from "node:assert/strict";
import { test } from "node:test";
import { development, holdout, type Expected } from "./bench/cases";
import { matchFindings, summarize } from "./bench/score";
import { compare, rawResult } from "./bench/compare";

test("benchmark splits have distinct sources and verbatim supporting labels", () => {
  const cases = [...development, ...holdout];
  assert.equal(new Set(cases.map(({ id }) => id)).size, cases.length);
  assert.equal(new Set(cases.map(({ text }) => text)).size, cases.length);
  assert.ok(holdout.length && development.length);
  for (const item of cases) {
    for (const target of [
      ...item.workItems,
      ...item.requirements,
      ...item.exclusions,
      ...item.uncertainties,
    ]) {
      assert.ok(
        item.text.includes(target.evidence),
        item.id + ": " + target.evidence,
      );
      assert.ok(target.alternatives.length, item.id);
    }
  }
});

test("benchmark matching counts unique labels even when an alternative overlaps", () => {
  const expected: Expected[] = [
    {
      category: "Feature",
      alternatives: ["login|checkout"],
      evidence: "Add checkout",
    },
    { category: "Feature", alternatives: ["login"], evidence: "Add login" },
  ];
  const observed = [
    {
      category: "Feature" as const,
      value: "Add login",
      evidence: [{ quote: "Add login", start: 0, end: 9 }],
    },
    {
      category: "Feature" as const,
      value: "Add checkout",
      evidence: [{ quote: "Add checkout", start: 10, end: 22 }],
    },
  ];
  assert.deepEqual(matchFindings(expected, observed), {
    counts: { matched: 2, expected: 2, predicted: 2 },
    grounded: 2,
  });
  assert.deepEqual(matchFindings(expected, observed.slice(0, 1)).counts, {
    matched: 1,
    expected: 2,
    predicted: 1,
  });
  assert.deepEqual(summarize([]).requirements.precision, [0, 0]);
});

test("comparison shares a first pass and leaves provider failures out of paired counts", async () => {
  const raw = [
    {
      category: "Deliverable",
      value: "Website",
      quote: "Build a website",
      status: "Confirmed",
    },
  ];
  assert.equal(
    rawResult("Build a website. Build a website.", raw).claims[0].evidence[0]
      .start,
    -1,
  );
  const first = development.find(({ id }) => id === "d-injection")!;
  const cases = [first, development[0], development[1]];
  const responses = [
    raw.map((candidate) => ({ ...candidate, reason: "", question: "" })),
    { reject: [0], omitted: false },
  ];
  let calls = 0;
  const result = await compare(cases, async () => {
    calls++;
    if (!responses.length) throw new Error("Provider status 429");
    return responses.shift();
  });
  assert.equal(calls, 3);
  assert.deepEqual(result.completed, { local: 3, firstPass: 1, verified: 1 });
  assert.deepEqual(result.sameCases.ids, [first.id]);
  assert.equal(result.rows.firstPass[0].task.predicted, 1);
  assert.equal(result.rows.verified[0].task.predicted, 0);
  assert.equal(result.failures.at(-1)?.stage, "not attempted");
});
