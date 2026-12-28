import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, preview, baseline, followup, shift } from "../src/replay";
import { analyse } from "../src/pipeline";
import { semantic } from "../gemini";
import { examples, sample } from "../src/types";
import { replayFindings } from "../src/replay";
import { anchored } from "../src/extract";

const brand = analyse(sample).claims;
const mixed = examples[2][1];
const mixedBase = analyse(mixed).claims;
const mixedReply =
  "my js  webite needs outlook login done and fix the slow checkout";
test("a provider switch and an excluded repair must be clarified separately", () => {
  const findings = replayFindings(
    mixed,
    mixedReply,
    analyse(mixedReply).claims,
  );
  const changes = compare(mixedBase, findings);
  assert.deepEqual(
    changes.map((c) => c.kind),
    ["Provider change", "Scope conflict"],
  );
  assert.deepEqual(
    changes.map((c) => c.prior?.value),
    ["Add Google login", "No checkout"],
  );
  assert.ok(
    changes.every(
      (c) => !c.allow && c.next.evidence.every((e) => anchored(mixedReply, e)),
    ),
  );
  const p = preview(
    mixedBase,
    changes,
    Object.fromEntries(changes.map((c) => [c.next.id, "ask"])),
  );
  assert.match(p.reply, /Outlook login replace Google login.*alongside/);
  assert.match(p.reply, /excluded checkout/);
  assert.deepEqual(p.before, p.after);
  assert.match(p.draft, /dashboard/);
});
test("Gemini fragments link a performance problem to the excluded component rather than the same adjective", () => {
  const pieces = [
    ["Deliverable", "website", "my js  webite"],
    ["Feature", "outlook login", "outlook login done"],
    ["Performance", "slow checkout", "fix the slow checkout"],
  ] as const;
  const incoming = pieces.map(([category, value, quote], i) => ({
    ...mixedBase[i],
    category,
    value,
    evidence: [
      {
        start: mixedReply.indexOf(quote),
        end: mixedReply.indexOf(quote) + quote.length,
        quote,
      },
    ],
  }));
  const changes = compare(
    mixedBase,
    replayFindings(mixed, mixedReply, incoming),
  );
  assert.equal(changes.length, 2);
  assert.equal(changes[1].prior?.category, "Exclusion");
  assert.equal(changes[1].kind, "Scope conflict");
});
test("new website requests and unrelated repairs survive existing-site matching", () => {
  for (const s of ["We need a new website.", "Fix the slow cart."]) {
    const changes = compare(
      mixedBase,
      replayFindings(mixed, s, analyse(s).claims),
    );
    assert.equal(changes.length, 1);
    assert.equal(changes[0].kind, "New request");
    assert.equal(changes[0].prior, undefined);
  }
});
const update =
  "i kinda want a vintage look to it so that it suits the shoes im selling,";
test("design direction changes even when neither preference is confirmed", () => {
  const changes = compare(
    brand,
    replayFindings(sample, update, analyse(update).claims),
  );
  assert.deepEqual(
    changes.map((c) => c.kind),
    ["Design change", "New context"],
  );
  assert.equal(changes[0].prior?.value, "modern");
  assert.match(changes[0].next.value, /vintage/);
  assert.equal(changes[1].next.value, "Selling shoes");
  assert.ok(
    changes.every(
      (c) => !c.allow && c.next.evidence.every((e) => anchored(update, e)),
    ),
  );
  const plan = preview(
    brand,
    changes,
    Object.fromEntries(changes.map((c) => [c.next.id, "ask"])),
  );
  assert.deepEqual(plan.before, plan.after);
  assert.match(plan.reply, /vintage.*modern/);
  assert.match(plan.reply, /showcase shoes/);
});
test("recover product context even if only the design was extracted", () => {
  const style = brand.find((c) => c.category === "Design")!;
  const changes = compare(
    brand,
    replayFindings(sample, update, [{ ...style, value: "Vintage aesthetic" }]),
  );
  assert.equal(changes[1].next.evidence[0].quote, "the shoes im selling");
  assert.equal(changes[0].prior, style);
});
test("repeat, hypothetical and negated products do not become new context", () => {
  for (const s of [
    "I don't sell shoes.",
    "Maybe we sell shoes.",
    "We sell shoes.",
  ]) {
    const original =
      s === "We sell shoes." ? "Build a site for my shoes." : sample;
    assert.ok(
      !replayFindings(original, s, []).some((c) => c.category === "Context"),
    );
  }
});
test("a different style and product can be detected without duplicating tasks", () => {
  const s = "I want a retro theme. We sell boots.";
  const changes = compare(brand, replayFindings(sample, s, analyse(s).claims));
  assert.deepEqual(
    changes.map((c) => c.kind),
    ["Design change", "New context"],
  );
});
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
