import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, preview, baseline, followup, shift } from "../src/replay";
import { analyse } from "../src/pipeline";
import { semantic } from "../gemini";
const base = analyse(baseline).claims;
const changes = compare(base, analyse(followup).claims);
test("a later release can add payments without reversing the initial exclusion", async () => {
  let calls = 0;
  const r = await semantic(
    "Please include online payments in the second release.",
    async () =>
      ++calls === 1
        ? [
            {
              category: "Feature",
              value: "Online payments",
              quote: "include online payments",
              status: "Confirmed",
              question: "",
              reason: "",
            },
          ]
        : { reject: [], omitted: false },
  );
  const [change] = compare(base, r.claims);
  assert.equal(change.kind, "New request");
  assert.match(change.next.evidence[0].quote, /second release/);
  assert.ok(
    preview(base, [change], { R01: "propose" }).claims.some(
      (c) => c.category === "Exclusion",
    ),
  );
});
test("replay distinguishes exclusion reversals, additions, scheduling and uncertainty", () => {
  assert.deepEqual(
    changes.map((c) => c.kind),
    ["Reversal", "New request", "Changed", "Uncertain"],
  );
  assert.equal(shift(changes[2]), "13 days earlier");
  assert.ok(!changes[3].allow);
});
test("proposals are reversible and do not mutate either source", () => {
  const before = JSON.stringify([base, changes]);
  const p = preview(base, changes, {
    R01: "propose",
    R02: "propose",
    R03: "keep",
    R04: "ask",
  });
  assert.equal(p.before.length, 2);
  assert.equal(p.after.length, 4);
  assert.ok(p.questions.some((q) => /payment provider/.test(q)));
  assert.match(p.reply, /Keep “Launch by 28 February/);
  assert.ok(!p.claims.some((c) => c.category === "Exclusion"));
  assert.ok(!p.after.some((c) => /diet/.test(c.value)));
  assert.equal(JSON.stringify([base, changes]), before);
  assert.equal(preview(base, changes, {}).after.length, 2);
});
test("cannot propose uncertain work even with a stale choice", () => {
  assert.equal(preview(base, changes, { R04: "propose" }).proposed.length, 0);
});
test("manual matching can correct an automatic match", () => {
  const unlinked = compare(base, analyse(followup).claims, { R01: "" });
  assert.equal(unlinked[0].prior, undefined);
});
test("relative dates do not produce numeric impacts", () => {
  const c = compare(base, analyse("Launch next Friday.").claims)[0];
  assert.equal(shift(c), undefined);
});
