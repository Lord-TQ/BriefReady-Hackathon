import { test } from "node:test";
import assert from "node:assert/strict";
import type { Claim } from "../src/types";
import {
  NOT_SURE_YET,
  detectMilestone,
  selectQuestions,
} from "../src/generate/questions";
import { analyse } from "../src/pipeline";
import { applyAnswers, asks } from "../src/answers";

const claim = (
  partial: Partial<Claim> & Pick<Claim, "id" | "category" | "value" | "status">,
): Claim => ({
  evidence: [],
  reason: "",
  ...partial,
});

test("defers payment provider until online sales vs browse-only is decided", () => {
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Scope",
      value: "Online sales",
      status: "Missing",
      question: "Should visitors buy online or only browse?",
      affects: ["Catalogue", "Checkout", "Estimate"],
    }),
    claim({
      id: "R02",
      category: "Constraint",
      value: "Payment provider",
      status: "Missing",
      question: "Which payment provider should we integrate?",
      affects: ["Integration", "Testing", "Cost"],
    }),
  ];

  const out = selectQuestions(claims);
  assert.deepEqual(
    out.questions.map((q) => q.id),
    ["R01"],
  );
  assert.equal(out.deferred.length, 1);
  assert.equal(out.deferred[0].id, "R02");
  assert.equal(out.deferred[0].waitingFor, "R01");
  assert.equal(out.suppressed.length, 0);
  assert.match(
    out.questions[0].priorityReason,
    /Catalogue, Checkout, Estimate/,
  );
});

test("suppresses payment provider when browse-only answer or payment exclusion exists", () => {
  const withAnswer: Claim[] = [
    claim({
      id: "R01",
      category: "Scope",
      value: "Online sales",
      status: "Missing",
      question: "Should visitors buy online or only browse?",
    }),
    claim({
      id: "R02",
      category: "Constraint",
      value: "Payment provider",
      status: "Missing",
      question: "Which payment provider should we integrate?",
    }),
  ];

  const suppressedByAnswer = selectQuestions(withAnswer, {
    answers: { R01: "Browse only" },
  });
  assert.ok(!suppressedByAnswer.questions.some((q) => q.id === "R02"));
  assert.equal(suppressedByAnswer.suppressed[0].id, "R02");
  assert.equal(suppressedByAnswer.suppressed[0].by, "R01");

  const withExclusion: Claim[] = [
    claim({
      id: "R01",
      category: "Exclusion",
      value: "No online payments",
      status: "Confirmed",
      evidence: [{ quote: "online payment nahi chahiye", start: 0, end: 27 }],
    }),
    claim({
      id: "R02",
      category: "Constraint",
      value: "Payment provider",
      status: "Missing",
      question: "Which payment provider should we integrate?",
    }),
  ];

  const suppressedByExclusion = selectQuestions(withExclusion);
  assert.deepEqual(suppressedByExclusion.questions, []);
  assert.equal(suppressedByExclusion.suppressed[0].by, "R01");
});

test("keeps payment provider active when buy online is confirmed or answered, and respects 'Not sure yet'", () => {
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Scope",
      value: "Online sales",
      status: "Missing",
      question: "Should visitors buy online or only browse?",
    }),
    claim({
      id: "R02",
      category: "Constraint",
      value: "Payment provider",
      status: "Missing",
      question: "Which payment provider should we integrate?",
    }),
  ];

  const buyOnline = selectQuestions(claims, { answers: { R01: "Buy online" } });
  assert.ok(buyOnline.questions.some((q) => q.id === "R02"));
  assert.equal(buyOnline.suppressed.length, 0);
  assert.equal(buyOnline.deferred.length, 0);

  const unsure = selectQuestions(claims, { answers: { R01: NOT_SURE_YET } });
  assert.deepEqual(
    unsure.questions.map((q) => q.id),
    ["R01"],
  );
  assert.equal(unsure.deferred[0].id, "R02");
});

test("preserves separate milestones instead of collapsing Timeline questions", () => {
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Timeline",
      value: "Prototype date",
      status: "Unclear",
      question: "When should the prototype be ready?",
      affects: ["Schedule"],
      priority: 30,
    }),
    claim({
      id: "R02",
      category: "Timeline",
      value: "Final delivery date",
      status: "Missing",
      question: "What is your final delivery date?",
      affects: ["Schedule", "Staffing"],
      priority: 25,
    }),
  ];

  assert.equal(detectMilestone(claims[0]), "prototype");
  assert.equal(detectMilestone(claims[1]), "delivery");

  const out = selectQuestions(claims);
  assert.deepEqual(
    out.questions.map((q) => q.id),
    ["R01", "R02"],
  );
});

test("enforces max 5 questions, preserves localizedQuestion, and adds dependency boost rationale", () => {
  const claims: Claim[] = Array.from({ length: 7 }, (_, i) =>
    claim({
      id: `R0${i + 1}`,
      category: i === 6 ? "Scope" : "Feature",
      value: `Item ${i + 1}`,
      status: "Missing",
      question: `Clarify item ${i + 1}?`,
      localizedQuestion: i === 6 ? "आइटम 7 स्पष्ट करें?" : undefined,
      priority: 10,
    }),
  );

  const boosts = new Map([
    [
      "R07",
      {
        score: 40,
        blockedTasks: ["W-R01", "W-R02"],
        reason: "Blocks 2 tasks.",
      },
    ],
  ]);

  const out = selectQuestions(claims, { dependencyBoosts: boosts });
  assert.equal(out.questions.length, 5);
  assert.equal(out.questions[0].id, "R07");
  assert.equal(out.questions[0].localizedQuestion, "आइटम 7 स्पष्ट करें?");
  assert.match(out.questions[0].priorityReason, /Unblocks 2 dependent tasks/);
});

test("suppresses account linking when Google login is excluded", () => {
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Exclusion",
      value: "No Google login",
      status: "Confirmed",
    }),
    claim({
      id: "R02",
      category: "Scope",
      value: "Account linking",
      status: "Missing",
      question: "How should Google sign-in work for existing accounts?",
    }),
  ];

  const out = selectQuestions(claims);
  assert.deepEqual(out.questions, []);
  assert.equal(out.suppressed[0].id, "R02");
  assert.equal(out.suppressed[0].by, "R01");
});

test("applyAnswers does not double-apply dependency boosts across repeated calls", () => {
  const first = analyse("Build a checkout flow for my online store.");
  const q1 = first.questions.find((q) =>
    /payment provider/i.test(q.question ?? ""),
  );
  assert.ok(q1, "expected payment provider question");
  const second = applyAnswers(first, first.claims, asks(first.questions), {});
  const q2 = second.questions.find((q) => q.id === q1.id);
  assert.ok(q2);
  assert.equal(q2.priority, q1.priority);
});

test("existing or withheld payments do not settle a new sales decision", () => {
  const sales = claim({
    id: "sales",
    category: "Scope",
    value: "Online sales",
    status: "Missing",
    question: "Should visitors buy online or only browse?",
  });
  const provider = claim({
    id: "provider",
    category: "Constraint",
    value: "Payment provider",
    status: "Missing",
    question: "Which payment provider should we integrate?",
  });
  for (const context of [
    claim({
      id: "context",
      category: "Context",
      value: "Existing checkout",
      status: "Confirmed",
    }),
    claim({
      id: "failed",
      category: "Feature",
      value: "Online payments",
      status: "Confirmed",
      withheld: "human_review",
    }),
    claim({
      id: "excluded",
      category: "Exclusion",
      value: "No checkout",
      status: "Confirmed",
      withheld: "human_review",
    }),
  ]) {
    const out = selectQuestions([context, sales, provider]);
    assert.deepEqual(
      out.questions.map((q) => q.id),
      ["sales"],
    );
    assert.equal(out.deferred[0]?.waitingFor, "sales");
  }
});

test("a sales decision in one phase does not unlock another phase's provider", () => {
  const out = selectQuestions([
    claim({
      id: "first",
      category: "Feature",
      value: "Online checkout in phase one",
      status: "Confirmed",
    }),
    claim({
      id: "sales",
      category: "Scope",
      value: "Online sales in phase two",
      status: "Missing",
      question: "Should visitors buy online or only browse in phase two?",
    }),
    claim({
      id: "provider",
      category: "Constraint",
      value: "Payment provider in phase two",
      status: "Missing",
      question: "Which payment provider in phase two?",
    }),
  ]);
  assert.deepEqual(
    out.questions.map((q) => q.id),
    ["sales"],
  );
  assert.equal(out.deferred[0]?.waitingFor, "sales");
});

test("clear sales answers stop repeated sales questions while unsure stays open", () => {
  const sales = claim({
    id: "sales",
    category: "Scope",
    value: "Online sales",
    status: "Missing",
    question: "Should visitors buy online or only browse?",
  });
  for (const answer of ["Buy online", "Browse only"]) {
    const out = selectQuestions([sales], { answers: { sales: answer } });
    assert.deepEqual(out.questions, []);
    assert.equal(
      sales.status,
      "Missing",
      "selection must not approve or mutate the decision",
    );
  }
  assert.equal(
    selectQuestions([sales], { answers: { sales: "Not sure yet" } }).questions
      .length,
    1,
  );
});

test("the five-question round preserves remaining questions for subsequent rounds", () => {
  const claims = Array.from({ length: 8 }, (_, i) =>
    claim({
      id: `Q${i}`,
      category: "Feature",
      value: `Item ${i}`,
      status: "Missing",
      question: `Clarify item ${i}?`,
    }),
  );
  const original = structuredClone(claims);
  const first = selectQuestions(claims).questions;
  assert.equal(first.length, 5);
  assert.deepEqual(claims, original);
  const answered = new Set(first.map((q) => q.id));
  const next = selectQuestions(
    claims.map((c) =>
      answered.has(c.id) ? { ...c, status: "Confirmed" as const } : c,
    ),
  );
  assert.equal(next.questions.length, 3);
  assert.ok(next.questions.every((q) => !answered.has(q.id)));
});
