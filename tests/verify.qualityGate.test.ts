import { test } from "node:test";
import assert from "node:assert/strict";
import { span } from "../src/extract";
import type { Claim } from "../src/types";
import { verifyClaim, verifyClaims } from "../src/verify/qualityGate";

const claim = (
  partial: Partial<Claim> & Pick<Claim, "id" | "category" | "value" | "status">,
): Claim => ({
  evidence: [],
  reason: "",
  ...partial,
});

test("passes confirmed claim with exact Unicode code-point span after emoji", () => {
  const source = "🙂 Build a contact form for my site.";
  const quote = "Build a contact form";
  const c = claim({
    id: "R01",
    category: "Feature",
    value: "Contact form",
    status: "Confirmed",
    evidence: [span(source, source.indexOf(quote), quote)],
  });

  const v = verifyClaim(source, c);
  assert.equal(v.status, "passed");
});

test("fails closed on fabricated quotes for Missing claims and bad offsets", () => {
  const source = "Build a website.";
  const missingBad = claim({
    id: "R01",
    category: "Budget",
    value: "Budget",
    status: "Missing",
    evidence: [{ quote: "₹25,000", start: 0, end: 7 }],
  });
  assert.equal(verifyClaim(source, missingBad).status, "failed");

  const badOffset = claim({
    id: "R02",
    category: "Feature",
    value: "Website",
    status: "Confirmed",
    evidence: [{ quote: "website", start: 0, end: 7 }],
  });
  assert.equal(verifyClaim(source, badOffset).status, "failed");

  const missingValid = claim({
    id: "R03",
    category: "Budget",
    value: "Budget",
    status: "Missing",
    reason: "No budget supplied.",
  });
  assert.equal(verifyClaim(source, missingValid).status, "needs_clarification");
});

test("rejects non-integer and out-of-bounds evidence coordinates", () => {
  const source = "Contact form";
  for (const [start, end] of [
    [0.5, source.length], [NaN, source.length],
    [0, source.length + 1], [0, Infinity], [0, source.length + 0.5],
  ]) {
    const c = claim({ id: "R01", category: "Feature", value: source,
      status: "Confirmed", evidence: [{ quote: source, start, end }] });
    assert.equal(verifyClaim(source, c).status, "failed", `${start}:${end}`);
  }
});

test("blocks excluded or Hinglish-negated work from passing as a confirmed feature", () => {
  const source = "No checkout in phase one.";
  const excludedTask = claim({
    id: "R01",
    category: "Feature",
    value: "Checkout",
    status: "Confirmed",
    evidence: [span(source, 0, "No checkout")],
  });
  assert.equal(verifyClaim(source, excludedTask).status, "failed");

  const hinglish = "Online payment nahi chahiye.";
  const badTask = claim({
    id: "R02",
    category: "Feature",
    value: "Online payment",
    status: "Confirmed",
    evidence: [span(hinglish, 0, "Online payment nahi chahiye")],
  });
  assert.equal(verifyClaim(hinglish, badTask).status, "failed");
});

test("catches dropped currency units, mismatched numbers, and tentative wording on confirmed claims", () => {
  const budgetSource = "Budget is ₹25,000.";
  const droppedCurrency = claim({
    id: "R01",
    category: "Budget",
    value: "25,000",
    status: "Confirmed",
    evidence: [span(budgetSource, 0, "Budget is ₹25,000")],
  });
  assert.equal(
    verifyClaim(budgetSource, droppedCurrency).status,
    "human_review",
  );

  const wrongNumber = claim({
    id: "R02",
    category: "Budget",
    value: "₹50,000",
    status: "Confirmed",
    evidence: [span(budgetSource, 0, "Budget is ₹25,000")],
  });
  assert.equal(verifyClaim(budgetSource, wrongNumber).status, "failed");

  const approxSource = "Around 2500 rupees.";
  const approxConfirmed = claim({
    id: "R03",
    category: "Budget",
    value: "2500 rupees",
    status: "Confirmed",
    evidence: [span(approxSource, 0, "Around 2500 rupees")],
  });
  assert.equal(
    verifyClaim(approxSource, approxConfirmed).status,
    "needs_clarification",
  );
});

test("flags human_review when global omission warnings are present and summarizes counts", () => {
  const source = "Build a website with a contact form.";
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Deliverable",
      value: "Website",
      status: "Confirmed",
      evidence: [span(source, 0, "Build a website")],
    }),
    claim({
      id: "R02",
      category: "Timeline",
      value: "ASAP",
      status: "Unclear",
      reason: "Relative wording.",
      evidence: [], // missing span on Unclear -> failed
    }),
  ];

  const summary = verifyClaims(source, claims, [
    "Review noted possible omitted requirements.",
  ]);
  assert.equal(summary.byClaim["R01"].status, "human_review");
  assert.equal(summary.byClaim["R02"].status, "failed");
  assert.equal(summary.humanReview, 1);
  assert.equal(summary.failed, 1);
});

test("settled client answer supersedes earlier tentative or negative evidence", () => {
  const source =
    "Maybe add online booking.\n\nClient answer · Should we add online booking?\nAdd online booking";
  const settledTentative = claim({
    id: "R01",
    category: "Feature",
    value: "Online booking",
    status: "Confirmed",
    evidence: [
      span(source, 0, "Maybe add online booking"),
      span(
        source,
        source.lastIndexOf("Add online booking"),
        "Add online booking",
      ),
    ],
  });
  assert.equal(verifyClaim(source, settledTentative).status, "passed");

  const exclSource =
    "No checkout.\n\nClient answer · Should checkout be included?\nYes";
  const settledPolarity = claim({
    id: "R02",
    category: "Feature",
    value: "Checkout",
    status: "Confirmed",
    evidence: [
      span(exclSource, 0, "No checkout"),
      span(exclSource, exclSource.lastIndexOf("Yes"), "Yes"),
    ],
  });
  assert.equal(verifyClaim(exclSource, settledPolarity).status, "passed");
});

test("flags mismatched currency identities even when both quote and value have currency and same number", () => {
  const source = "Budget is EUR 100.";
  const mismatched = claim({
    id: "R01",
    category: "Budget",
    value: "USD 100",
    status: "Confirmed",
    evidence: [span(source, 0, "Budget is EUR 100")],
  });
  assert.equal(verifyClaim(source, mismatched).status, "failed");

  const sameSymbolCode = "Budget is ₹25,000.";
  const matching = claim({
    id: "R02",
    category: "Budget",
    value: "INR 25,000",
    status: "Confirmed",
    evidence: [span(sameSymbolCode, 0, "Budget is ₹25,000")],
  });
  assert.equal(verifyClaim(sameSymbolCode, matching).status, "passed");
});
