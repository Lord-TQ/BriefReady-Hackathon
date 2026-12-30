import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { applyAnswers, asks } from "../src/answers";
import { analyse, conflictGroups } from "../src/pipeline";
import type { Claim } from "../src/types";

const ids = (claims: Claim[]) => conflictGroups(claims).map((g) => g.id);
const both =
  "Build a website. Budget ₹40,000. Launch by 1 May 2027. Add checkout. " +
  "No checkout. Budget ₹60,000. Launch by 9 June 2027.";

test("each kind of conflict has its own id and keeps every side", () => {
  const groups = conflictGroups(analyse(both).claims);
  assert.deepEqual(groups.map((g) => g.id).sort(), [
    "budget",
    "scope:checkout",
    "timeline:delivery",
  ]);
  for (const { sides } of groups) {
    assert.equal(sides.length, 2);
    assert.ok(sides.every((c) => c.status === "Unclear" && c.evidence.length));
  }
  assert.deepEqual(
    ids(analyse("Make the website modern. Make the website vintage.").claims),
    // The style engine calls the site as a whole "product".
    ["design:product"],
  );
});

test("different milestones and requests without conflicts have no id", () => {
  for (const source of [
    "Prototype by 1 May 2027. Final delivery by 9 June 2027.",
    "Build a website with a contact form. No checkout. Budget ₹40,000.",
    "Budget ₹40,000. Correction, the budget is ₹60,000.",
  ]) {
    const { claims } = analyse(source);
    assert.deepEqual(ids(claims), [], source);
    assert.ok(claims.every((c) => c.conflict === undefined));
  }
});

test("ids survive new wording, order and unrelated edits", () => {
  const moved =
    "Hello! 😀 Launch by 9 June 2027. Budget ₹60,000. We do not want checkout. " +
    "Please include a checkout. Budget ₹40,000. Launch by 1 May 2027.";
  assert.deepEqual(
    ids(analyse(moved).claims).sort(),
    ids(analyse(both).claims).sort(),
  );
});

test("one exclusion that clashes with several requests is a single conflict", () => {
  const groups = conflictGroups(
    analyse("Add Stripe payments. Add a checkout. No online payments.").claims,
  );
  assert.equal(groups.length, 1);
  assert.equal(groups[0].sides.length, 3);
});

test("Gemini and local analysis agree on conflict ids", async () => {
  // The model reports one side of each. The local rules restore the other.
  const offer = (category: string, value: string, quote: string) => ({
    category,
    value,
    quote,
    status: "Confirmed",
    reason: "",
    question: "",
  });
  const { claims } = await semantic(both, async (_, payload) =>
    (payload as { claims?: unknown }).claims
      ? { reject: [], omitted: false }
      : [
          offer("Budget", "Budget of ₹60,000", "Budget ₹60,000"),
          offer("Timeline", "Launch 9 June 2027", "Launch by 9 June 2027"),
          offer("Feature", "Checkout", "Add checkout"),
          offer("Exclusion", "Checkout is excluded", "No checkout"),
        ],
  );
  assert.deepEqual(ids(claims).sort(), ids(analyse(both).claims).sort());
});

test("an answer closes its conflict and leaves the others open", () => {
  const result = analyse(both);
  const list = asks(result.claims.filter((c) => c.status !== "Confirmed"));
  const budget = list.find((a) => /budget/i.test(a.question))!;
  const next = applyAnswers(result, result.claims, list, {
    [budget.id]: "₹60,000",
  });
  assert.deepEqual(ids(next.claims).sort(), [
    "scope:checkout",
    "timeline:delivery",
  ]);
  assert.ok(
    next.claims
      .filter((c) => c.status === "Confirmed")
      .every((c) => !c.conflict),
  );
});
