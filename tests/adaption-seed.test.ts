import assert from "node:assert/strict";
import { test } from "node:test";
import { anchored } from "../src/extract";
import { adaptionSeed } from "./bench/adaptionSeed";
import { development, holdout } from "./bench/cases";

test("Adaption seed exports only development rows with original evidence", () => {
  const seed = adaptionSeed();
  assert.deepEqual(
    seed.map(({ example_id }) => example_id),
    development.map(({ id }) => id),
  );
  const sources = new Set(holdout.map(({ text }) => text));
  for (const { prompt, completion } of seed) {
    const { source } = JSON.parse(prompt);
    assert.ok(!sources.has(source));
    for (const candidate of JSON.parse(completion).candidates)
      assert.ok(anchored(source, candidate.evidence));
  }
});
