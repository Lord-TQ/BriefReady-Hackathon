import { test } from "node:test";
import assert from "node:assert/strict";
import { review } from "../src/api";
import { analyse } from "../src/pipeline";
test("review requires consent and accepts matching evidence from the analysis contract", async (t) => {
  const source = "Build a website with a gallery. No online payments.";
  const result = analyse(source);
  const signal = new AbortController().signal;
  const fake = t.mock.method(globalThis, "fetch", async () =>
    Response.json(result),
  );
  await assert.rejects(review(source, false, signal), /consent/);
  assert.equal(fake.mock.callCount(), 0);
  assert.deepEqual(
    (await review(source, true, signal)).claims,
    result.claims.map((c) => JSON.parse(JSON.stringify(c))),
  );
  await assert.rejects(review(source + " Updated", true, signal), /Incomplete/);
});
test("review rejects malformed claims and partial coverage", async (t) => {
  const source = "Build a website.";
  const result = analyse(source);
  const signal = new AbortController().signal;
  for (const data of [
    { ...result, claims: [{ id: "broken" }] },
    { ...result, processing: { completed: 1, total: 2 } },
  ]) {
    const fake = t.mock.method(globalThis, "fetch", async () =>
      Response.json(data),
    );
    await assert.rejects(review(source, true, signal), /Incomplete/);
    fake.mock.restore();
  }
});
