import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { anchored } from "../src/extract";
import { tasks } from "../src/pipeline";
import {
  requestWindows,
  SegmentedAnalysisError,
  singlePassLimit,
} from "../src/understand/segmentation";

const notes = "This section contains background notes about the project. 🚀\n";
const source =
  "Budget cap ₹40,000.\n" +
  notes.repeat(172) +
  "Add Google login.\n" +
  notes.repeat(132) +
  "No checkout. Budget cap ₹45,000.";

test("large requests keep exact UTF-16 windows, global code-point quotes and shared constraints", async () => {
  const windows = requestWindows(source);
  assert.ok(windows.length > 1 && windows.length <= 3);
  assert.ok(
    windows.every(
      ({ text }) =>
        text.length <= singlePassLimit &&
        !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/u.test(text),
    ),
  );
  const proposals = [
    ["Budget", "Budget cap ₹40,000", "Budget cap ₹40,000"],
    ["Feature", "Google login", "Add Google login"],
    ["Exclusion", "No checkout", "No checkout"],
    ["Budget", "Budget cap ₹45,000", "Budget cap ₹45,000"],
  ];
  const result = await semantic(source, async (_, payload) => {
    const body = payload as { source: string; claims?: unknown[] };
    if (body.claims) return { reject: [], omitted: false };
    return proposals
      .filter(([, , quote]) => body.source.includes(quote))
      .map(([category, value, quote]) => ({
        category,
        value,
        quote,
        status: "Confirmed",
        reason: "",
        question: "",
      }));
  });
  assert.deepEqual(result.processing, {
    completed: windows.length,
    total: windows.length,
  });
  assert.deepEqual(
    tasks(result.claims).map(({ value }) => value),
    ["Google login"],
  );
  const budgets = result.claims.filter(({ category }) => category === "Budget");
  assert.equal(budgets.length, 2);
  assert.ok(budgets.every(({ status }) => status === "Unclear"));
  assert.ok(
    result.claims.every((claim) =>
      claim.evidence.every((quote) => anchored(source, quote)),
    ),
  );
});

test("an incomplete cloud window reports progress and prevents a partial result", async () => {
  let calls = 0;
  await assert.rejects(
    semantic(source, async () => {
      if (++calls === 1) return [];
      if (calls === 2) return { reject: [], omitted: false };
      throw new Error("Provider status 503");
    }),
    (error: unknown) =>
      error instanceof SegmentedAnalysisError &&
      error.completed === 1 &&
      error.total >= 2,
  );
  assert.throws(
    () => requestWindows("x".repeat(singlePassLimit + 1)),
    /paragraph break/,
  );
});
