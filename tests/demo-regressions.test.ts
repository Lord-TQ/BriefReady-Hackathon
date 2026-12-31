import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { analyse } from "../src/pipeline";
import { span } from "../src/extract";

test("preserve the existing payment flow as a reviewed constraint", async () => {
  const source = "Fix the slow checkout. The current payment flow must stay unchanged.";
  const evaluate = (reject: boolean) => semantic(source, async (_, input) => {
    if (!Object.hasOwn(input as object, "claims")) return [{ category: "Exclusion", value: "No changes to payment flow", quote: "The current payment flow must stay unchanged", status: "Confirmed", reason: "", question: "" }];
    const claims = (input as { claims: { category: string }[] }).claims;
    const index = claims.findIndex((c) => c.category === "Constraint");
    assert.notEqual(index, -1);
    return { reject: reject ? [index] : [], omitted: false, language: "en", translations: [] };
  });
  const accepted = await evaluate(false);
  assert.ok(accepted.claims.some((c) => c.category === "Constraint" && c.status === "Confirmed" && /payment flow must stay unchanged/i.test(c.value)));
  assert.ok(!accepted.claims.some((c) => c.category === "Exclusion" && /payment flow/i.test(c.value)));
  const rejected = await evaluate(true);
  assert.ok(!rejected.claims.some((c) => c.category === "Constraint" && c.status === "Confirmed" && /payment flow/i.test(c.value)));
});

test("rejected milestone remains a timeline question and does not become generic scope", async () => {
  const source = "Fix the slow checkout on our existing website. The current payment flow must stay unchanged. We need a working prototype by 30 June.";
  const result = await semantic(source, async (_, input) => {
    if (!Object.hasOwn(input as object, "claims")) return [];
    const claims = (input as { claims: { category: string }[] }).claims;
    return { reject: claims.map((_, i) => i), omitted: true, language: "en", translations: [] };
  });
  assert.ok(result.claims.some((c) => c.category === "Timeline" && c.evidence.some((e) => /30 June/.test(e.quote))));
  assert.ok(!result.claims.some((c) => c.category === "Scope" && /prototype by 30 June/.test(c.value)));
  assert.ok(!result.claims.some((c) => c.category === "Timeline" && c.status === "Missing" && c.value === "Delivery date"));
});

test("preserving payment flow does not conflict with a checkout repair", () => {
  const source = "Fix the slow checkout. The current payment flow must stay unchanged.";
  const repair = "Fix the slow checkout";
  const preserve = "The current payment flow must stay unchanged";
  const result = analyse(source, { warnings: [], claims: [
    { id: "", category: "Feature", status: "Confirmed", value: repair, reason: "", evidence: [span(source, source.indexOf(repair), repair)] },
    { id: "", category: "Exclusion", status: "Unclear", value: "No changes to payment flow", reason: "Review the boundary", evidence: [span(source, source.indexOf(preserve), preserve)] },
  ] });
  assert.ok(result.claims.every((c) => c.reason !== "The same work appears requested and excluded."));
});

test("conflicting amounts stay unresolved even if the reviewer accepts one", async () => {
  const source = "Build a bakery website with a contact form. The budget is ₹25,000 and the budget is ₹40,000.";
  const result = await semantic(source, async (_, input) => Object.hasOwn(input as object, "claims")
    ? { reject: [], omitted: false, language: "hi", translations: [] }
    : [{ category: "Budget", value: "₹40,000", quote: "the budget is ₹40,000", status: "Confirmed", reason: "", question: "" }]);
  const budget = result.claims.filter((c) => c.category === "Budget");
  assert.equal(budget.length, 1);
  assert.equal(budget[0].status, "Unclear");
  assert.match(budget[0].value, /25,000.*40,000/);
  assert.equal(result.language, "en");
});

test("a budget conflict leaves independent website and form requirements confirmed", async () => {
  const source = "Build a bakery website with a contact form. The budget is 25000 and the budget is 40000.";
  const candidate = (category: string, quote: string) => ({
    category, value: quote, quote, status: "Confirmed", reason: "", question: "",
  });
  const result = await semantic(source, async (_, input) =>
    Object.hasOwn(input as object, "claims")
      ? { reject: [], omitted: false, language: "en", translations: [] }
      : [
          candidate("Deliverable", "bakery website"),
          candidate("Feature", "contact form"),
          candidate("Budget", "the budget is 40000"),
        ],
  );
  for (const value of ["bakery website", "contact form"])
    assert.ok(result.claims.some((c) => c.value === value && c.status === "Confirmed"));
  const budgets = result.claims.filter((c) => c.category === "Budget");
  assert.equal(budgets.length, 1);
  assert.equal(budgets[0].status, "Unclear");
  assert.match(budgets[0].value, /25000.*40000/);
});
