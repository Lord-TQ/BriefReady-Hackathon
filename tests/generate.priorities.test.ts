import assert from "node:assert/strict";
import { test } from "node:test";
import { applyAnswers, asks } from "../src/answers";
import { selectQuestions } from "../src/generate/questions";
import { analyse, prioritise, sections, tasks } from "../src/pipeline";
import type { Claim, Result } from "../src/types";

const claim = (
  id: string,
  category: Claim["category"],
  value: string,
  question?: string,
  status: Claim["status"] = "Missing",
): Claim => ({
  id,
  category,
  value,
  question,
  status,
  reason: "",
  evidence: [],
});
const asked = (r: Result) => r.questions.map((q) => q.question).join("\n");

test("work ruled out of one phase can still be planned for another", () => {
  const r = analyse("No checkout in phase one. Build checkout in phase two.");
  assert.deepEqual(
    tasks(r.claims).map((c) => c.value),
    ["Build checkout in phase two"],
  );
  assert.match(asked(r), /payment provider/);
  assert.equal(r.suppressedQuestions!.length, 0);
  const brief = sections(r.claims).map((s) => s.body);
  assert.ok(brief.some((body) => /No checkout in phase one/.test(body)));
  // The same phase, or no phase at all, is still a contradiction.
  for (const source of [
    "No checkout in phase two. Build checkout in phase two.",
    "No checkout. Build checkout in phase two.",
  ])
    assert.match(asked(analyse(source)), /in scope\?/, source);
});

test("a phase's exclusion hides only that phase's question", () => {
  const out = selectQuestions([
    claim("R01", "Exclusion", "No checkout in phase one", "", "Confirmed"),
    claim("R02", "Feature", "Checkout in phase two", "", "Confirmed"),
    claim(
      "R03",
      "Constraint",
      "Payment provider",
      "Which payment provider in phase one?",
    ),
    claim(
      "R04",
      "Constraint",
      "Payment provider",
      "Which payment provider in phase two?",
    ),
  ]);
  assert.deepEqual(
    out.questions.map((q) => q.id),
    ["R04"],
  );
  assert.deepEqual(
    out.suppressed.map((q) => q.id),
    ["R03"],
  );
});

test("independent questions in one category are both asked", () => {
  const ids = (...claims: Claim[]) =>
    selectQuestions(claims).questions.map((q) => q.id);
  assert.deepEqual(
    ids(
      claim("A", "Budget", "Design budget", "What is the design budget?"),
      claim(
        "B",
        "Budget",
        "Development budget",
        "What is the development budget?",
      ),
    ),
    ["A", "B"],
  );
  assert.deepEqual(
    ids(
      claim("A", "Budget", "Budget", "What budget range is approved?"),
      claim("B", "Budget", "Budget", "Which budget should we use?"),
    ),
    ["A"],
  );
});

test("an answer about one part leaves the other part open", () => {
  const first = analyse(
    "Build a modern gallery. The admin page must look clean.",
  );
  const styles = first.questions.filter((q) => q.category === "Design");
  assert.equal(styles.length, 2);
  assert.notEqual(styles[0].question, styles[1].question);
  const next = applyAnswers(first, first.claims, asks(first.questions), {
    [styles[0].id]: "Like apple.com",
  });
  const left = next.claims.find((c) => c.id === styles[1].id)!;
  assert.equal(left.status, "Unclear");
});

test("every list ranks questions alike, however often they are ranked", () => {
  for (const source of [
    "Build an online store. Add Google login.",
    "Create a mobile app with class booking for our gym.",
    "Build a website for my clothing brand. Need it ASAP.",
    "No checkout in phase one. Build checkout in phase two.",
  ]) {
    let r = analyse(source);
    for (let round = 0; round < 3; round++) {
      const list = (questions: Claim[]) =>
        questions.map((q) => [q.id, q.priority, q.priorityReason]);
      assert.deepEqual(list(prioritise(r.claims)), list(r.questions), source);
      const before = list(r.questions);
      r = applyAnswers(r, r.claims, asks(r.questions), {});
      assert.deepEqual(list(r.questions), before, source);
    }
  }
});

test("an answer unlocks the next decisions and ranks them with the rest", () => {
  const first = analyse("Build a website for my clothing brand.");
  const sales = first.claims.find((c) => c.decision === "site.sales")!;
  const next = applyAnswers(first, first.claims, asks(first.questions), {
    [sales.id]: "Buy online",
  });
  const provider = next.claims.find((c) => c.decision === "store.provider")!;
  assert.equal(provider.status, "Missing");
  assert.ok(provider.basePriority! > 0);
  assert.ok(next.questions.includes(provider));
  assert.ok(next.dependencies!.byDecision[provider.id]);
  const browse = applyAnswers(first, first.claims, asks(first.questions), {
    [sales.id]: "Only browse",
  });
  assert.doesNotMatch(asked(browse), /payment provider/);
});
