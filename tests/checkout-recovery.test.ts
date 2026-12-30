import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { analyse, tasks } from "../src/pipeline";
import { compare, preview, replayFindings } from "../src/replay";
import { anchored } from "../src/extract";

const original =
  "I already have a React website. Add Google login and fix the slow loading dashboard. No checkout. Budget capped at $2,000.";
const source =
  "my js webite needs outlook login done and fix the slow checkout";

test("repair recovery generalizes and never promotes negated or tentative work", async () => {
  for (const text of [
    "Add Outlook login and improve checkout speed.",
    "Fix the checkout page without changing payment providers.",
    "Repair the slow cart.",
    "Optimise the dashboard.",
  ]) {
    const result = await semantic(text, async (_, input) =>
      Object.hasOwn(input as object, "claims")
        ? { reject: [], omitted: false }
        : [],
    );
    assert.ok(
      result.claims.some((c) => /checkout|cart|dashboard/i.test(c.value)),
      text,
    );
    assert.ok(
      result.claims.flatMap((c) => c.evidence).every((e) => anchored(text, e)),
    );
  }
  for (const text of [
    "Do not fix checkout.",
    "Maybe improve checkout speed.",
    "If approved, fix checkout.",
    "Remove checkout completely.",
    "Improve dashboard speed but do not introduce checkout.",
  ]) {
    const result = await semantic(text, async (_, input) =>
      Object.hasOwn(input as object, "claims")
        ? { reject: [], omitted: false }
        : [],
    );
    assert.ok(
      !tasks(result.claims).some((c) => /checkout/i.test(c.value)),
      text,
    );
  }
});

for (const rejected of [false, true]) {
  test(`missing repair survives provider omission (review rejection: ${rejected})`, async () => {
    let calls = 0;
    const result = await semantic(source, async (_, input) => {
      calls++;
      if (!Object.hasOwn(input as object, "claims"))
        return [
          {
            category: "Feature",
            value: "Outlook login",
            quote: "outlook login done",
            status: "Confirmed",
            reason: "",
            question: "",
          },
        ];
      const claims = (input as { claims: { value: string; index: number }[] })
        .claims;
      const repair = claims.find((c) => /checkout/i.test(c.value));
      assert.ok(repair, "independent reviewer must see the recovered repair");
      return { reject: rejected ? [repair.index] : [], omitted: false };
    });
    assert.equal(calls, 2);
    const base = analyse(original).claims;
    const changes = compare(
      base,
      replayFindings(original, source, result.claims),
    );
    assert.equal(changes.length, 2);
    const checkout = changes.find((c) => /checkout/i.test(c.next.value))!;
    assert.ok(checkout);
    assert.equal(checkout.kind, "Scope conflict");
    assert.equal(checkout.allow, false);
    assert.ok(checkout.next.evidence.every((e) => anchored(source, e)));
    if (rejected) {
      assert.equal(checkout.next.withheld, "human_review");
      assert.ok(!tasks(result.claims).some((c) => /checkout/i.test(c.value)));
    }
    const proposal = preview(
      base,
      changes,
      Object.fromEntries(changes.map((c) => [c.next.id, "ask"])),
    );
    assert.deepEqual(proposal.before, proposal.after);
    assert.match(proposal.draft, /dashboard/i);
    assert.match(proposal.draft, /2,000/);
    assert.match(proposal.reply, /checkout/i);
  });
}

test("a broad Outlook citation cannot hide a separate checkout repair", async () => {
  const result = await semantic(source, async (_, input) =>
    Object.hasOwn(input as object, "claims")
      ? { reject: [], omitted: false }
      : [
          {
            category: "Feature",
            value: "Outlook login",
            quote: source,
            status: "Confirmed",
            reason: "",
            question: "",
          },
        ],
  );
  const changes = compare(
    analyse(original).claims,
    replayFindings(original, source, result.claims),
  );
  assert.match(changes.map((c) => c.next.value).join(" / "), /checkout/i);
  assert.ok(changes.some((c) => c.kind === "Scope conflict" && !c.allow));
});
