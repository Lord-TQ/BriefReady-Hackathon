import assert from "node:assert/strict";
import { test } from "node:test";
import { span } from "../src/extract";
import { analyse } from "../src/pipeline";
import { applyAnswers, asks } from "../src/answers";
import type { Category, Claim } from "../src/types";
import { verifyClaim, verifyClaims } from "../src/verify/qualityGate";

type Row = [quote: string, category: Category, value: string, source?: string];
const check = (
  [quote, category, value, source = quote]: Row,
  reviewed = false,
) =>
  verifyClaim(
    source,
    {
      id: "R01",
      category,
      value,
      status: "Confirmed",
      reason: "",
      evidence: [span(source, source.indexOf(quote), quote)],
    },
    [],
    { reviewed },
  );

test("the audit's unsupported findings are rejected, with or without a Gemini review", () => {
  for (const row of [
    ["Build a contact form.", "Feature", "Implement Stripe checkout"],
    ["Deadline 30 January 2027.", "Timeline", "Deadline 1 January 2027"],
    ["Budget 500.", "Budget", "Budget USD 500"],
    ["Build a contact form.", "Budget", "Budget USD 500"],
    ["बजट ₹५००० है।", "Budget", "Budget ₹9,999"],
    ["No checkout.", "Feature", "Checkout"],
    ["No checkout.", "Scope", "Checkout is a confirmed feature"],
  ] as Row[])
    for (const reviewed of [false, true])
      assert.equal(check(row, reviewed).status, "failed", row.join(" | "));
});

test("a wrong fact is never verified", () => {
  for (const row of [
    // Another subject, or more than the quote says.
    ["Build a contact form.", "Feature", "Admin dashboard"],
    ["Build a contact form.", "Feature", "Contact form with file upload"],
    ["Integrate PayPal", "Feature", "Stripe integration"],
    ["Add a blog", "Feature", "WordPress blog"],
    // Dates.
    ["Deadline 30 January 2027.", "Timeline", "30 January 2028"],
    ["Deadline 30 January", "Timeline", "30 January 2027"],
    ["Deadline 21 January 2027", "Timeline", "1 January 2027"],
    ["by 5/1/2027", "Timeline", "5 January 2027"],
    ["Prototype by 10 May 2027", "Timeline", "10 May 2027"],
    ["Prototype by 10 May 2027", "Timeline", "Beta by 10 May 2027"],
    // Amounts, units and currencies.
    ["Budget $500", "Budget", "$5,000"],
    ["Budget $25,000", "Budget", "5,000"],
    ["Budget ₹500", "Budget", "$500"],
    ["Budget $500", "Budget", "AUD 500"],
    ["Budget 500 USD", "Budget", "500"],
    ["Budget $500 per month", "Budget", "$500"],
    ["We have 500 users", "Budget", "Budget 500"],
    ["Deliver in 30 days", "Timeline", "Deliver in 30 weeks"],
    ["Build 3 pages in 5 days", "Deliverable", "5 pages in 3 days"],
    ["Support many users", "Performance", "Support 10,000 users"],
    // Polarity, doubt and speaker.
    ["Don't use blue", "Design", "Blue colour scheme"],
    ["ऑनलाइन पेमेंट नहीं चाहिए", "Feature", "Online payments"],
    ["Build a contact form", "Exclusion", "No contact form"],
    ["Maybe add a blog", "Feature", "Blog"],
    ["If budget allows, add chat", "Feature", "Chat"],
    ["Designer: Add a video background", "Feature", "Video background"],
    // Releases.
    ["Add checkout in phase two", "Feature", "Checkout in phase one"],
    ["Add checkout in phase two", "Feature", "Add checkout"],
    ["Add checkout", "Feature", "Checkout in phase 1"],
  ] as Row[])
    for (const reviewed of [false, true])
      assert.notEqual(check(row, reviewed).status, "passed", row.join(" | "));
});

test("ordinary paraphrases of the client's words still pass", () => {
  for (const row of [
    ["Users should be able to register", "Feature", "User registration"],
    ["book personal trainers", "Feature", "Personal trainer booking"],
    ["fix the slow checkout", "Feature", "Improve checkout performance"],
    ["Accept cards through Stripe", "Feature", "Stripe card payments"],
    ["Two-factor login", "Feature", "2FA login"],
    ["OAuth2 login", "Feature", "OAuth2 login"],
    ["In phase two add checkout", "Feature", "Checkout in phase 2"],
    ["we don't need a shop", "Exclusion", "No online store"],
    ["Do not change the database", "Constraint", "No database changes"],
    [
      "Our team will supply the photos",
      "Responsibility",
      "Client supplies photos",
    ],
    ["respond within 2 seconds", "Performance", "2-second response time"],
    ["budget is 25k USD", "Budget", "$25,000"],
    ["we can spend twenty five thousand rupees", "Budget", "₹25,000"],
    ["Budget 1.2 lakh rupees", "Budget", "₹1,20,000"],
    ["1,20,000", "Budget", "₹1,20,000", "Finance approved ₹1,20,000 for this."],
    ["monthly budget of ₹5,000", "Budget", "₹5,000 monthly"],
    ["go live on 18/06/2027", "Timeline", "Launch on 18 June 2027"],
    ["a prototype by 10 May 2027", "Timeline", "Prototype by 10 May 2027"],
    ["बजट ₹५००० है", "Budget", "Budget ₹5,000"],
    ["मुझे वेबसाइट चाहिए", "Deliverable", "Website"],
  ] as Row[]) {
    const { status, reasons } = check(row);
    assert.equal(status, "passed", row.join(" | ") + ": " + reasons[0]);
  }
});

test("a Gemini review can vouch for a translation, never for a wrong fact", () => {
  for (const row of [
    ["ग्राहक ऑनलाइन बुकिंग कर सकें", "Feature", "Online booking for customers"],
    ["१८ जून २०२७ तक चाहिए", "Timeline", "Delivery by 18 June 2027"],
    ["Necesito una tienda en línea", "Deliverable", "Online store"],
  ] as Row[]) {
    assert.equal(check(row).status, "human_review", row[0]);
    assert.equal(check(row, true).status, "passed", row[0]);
  }
  assert.equal(
    check(
      ["ग्राहक १०० बुकिंग कर सकें", "Feature", "Booking for 500 customers"],
      true,
    ).status,
    "failed",
  );
});

test("a fact from elsewhere in the request goes to a person", () => {
  for (const row of [
    ["Budget 500", "Budget", "USD 500", "All prices are in USD. Budget 500."],
    ["Add login", "Feature", "Google login", "We use Google. Add login."],
  ] as Row[])
    assert.equal(check(row).status, "human_review", row.join(" | "));
});

test("the latest answer or correction decides, not the words it replaced", () => {
  const first = analyse("Build a website. Budget 500.");
  const open = first.claims.filter((c) => c.status !== "Confirmed");
  const budget = open.find((c) => c.category === "Budget")!;
  assert.ok(budget, "the budget needs a currency");
  const { source, claims } = applyAnswers(first, first.claims, asks(open), {
    [budget.id]: "$700",
  });
  const settled = claims.find((c) => c.id === budget.id)!;
  assert.equal(verifyClaim(source, settled).status, "passed");
  const wrong: Claim = { ...settled, value: "$500" };
  assert.equal(verifyClaim(source, wrong).status, "failed");
  const corrected = analyse("Budget is ₹500. Sorry, the budget is ₹900.");
  const { byClaim } = verifyClaims(corrected.source, corrected.claims);
  for (const c of corrected.claims.filter((c) => c.status === "Confirmed"))
    assert.equal(byClaim[c.id].status, "passed", c.value);
});

test("crafted text cannot stall the checks", () => {
  for (const size of [2_900, 24_000])
    for (const piece of [
      "a",
      "1",
      "1,",
      "1.",
      "one-",
      " ",
      "é",
      "$",
      "पहल",
      "phase ",
      "a and ",
    ])
      for (const category of ["Feature", "Budget", "Timeline"] as const) {
        const quote = "x" + piece.repeat(size / piece.length) + "x";
        const began = performance.now();
        check([quote, category, quote + " y"]);
        const took = performance.now() - began;
        assert.ok(took < 1000, `${piece} × ${size}: ${Math.round(took)} ms`);
      }
});

test("a long repetitive request is checked without stalling", () => {
  const source = (
    "Build a website " + "the gallery must be fast and modern ".repeat(700)
  ).slice(0, 23_900);
  const started = performance.now();
  const { claims } = analyse(source);
  // It took 30 seconds before repeated quotes were merged.
  assert.ok(performance.now() - started < 10_000);
  for (const { evidence } of claims)
    assert.equal(
      new Set(evidence.map((s) => s.start + "-" + s.end)).size,
      evidence.length,
    );
});
