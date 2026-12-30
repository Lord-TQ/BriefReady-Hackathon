import assert from "node:assert/strict";
import { test } from "node:test";
import { development, holdout, type Expected } from "./bench/cases";
import { matchFindings, summarize } from "./bench/score";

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
