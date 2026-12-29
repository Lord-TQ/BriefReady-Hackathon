import { test } from "node:test";
import assert from "node:assert/strict";
import { semantic } from "../gemini";
import { analyse, sections, unresolved } from "../src/pipeline";
import { anchored } from "../src/extract";
import type { Candidate } from "../src/types";

const confirmed = (
  category: Candidate["category"],
  value: string,
  quote = value,
): Candidate => ({
  category,
  value,
  quote,
  status: "Confirmed",
  reason: "",
  question: "",
});
async function reviewed(source: string, candidates: Candidate[]) {
  let n = 0;
  return semantic(source, async () =>
    ++n === 1 ? candidates : { reject: [], omitted: false },
  );
}
test("bare Gemini dates retain the prototype and final delivery clauses", async () => {
  const source =
    "We need a working prototype by 10 February 2027 and the final application by 28 February 2027.";
  const r = await reviewed(source, [
    confirmed("Timeline", "10 February 2027", "by 10 February 2027"),
    confirmed("Timeline", "28 February 2027", "by 28 February 2027"),
  ]);
  const timeline = sections(r.claims).find((s) => s.title === "Timeline")!;
  assert.match(timeline.body, /prototype by 10 February 2027/);
  assert.match(timeline.body, /final application by 28 February 2027/);
  assert.ok(!r.questions.some((c) => c.category === "Timeline"));
});
test("two deadlines for the same prototype require clarification even on matching days of different months", async () => {
  const a = "Prototype by 10 February 2027",
    b = "Prototype by 10 March 2027";
  const r = await reviewed(a + ". " + b + ".", [
    confirmed("Timeline", a),
    confirmed("Timeline", b),
  ]);
  assert.equal(
    r.claims.filter((c) => c.category === "Timeline" && c.status === "Unclear")
      .length,
    2,
  );
  assert.match(r.questions[0].question!, /prototype/);
});
test("a bare exclusion label in model output retains the prohibition and release boundary", async () => {
  const source = "Don't include online payments in the first release.";
  const r = await reviewed(source, [
    confirmed("Exclusion", "Online payments", "online payments"),
  ]);
  assert.match(
    sections(r.claims).find((s) => s.title === "Constraints & exclusions")!
      .body,
    /Don't include online payments in the first release/,
  );
});
test("quality omissions are recovered only as unresolved terms, with exact offsets", async () => {
  const source =
    "🌟 The application should be fast, scalable, secure and extremely easy to use.";
  const r = await reviewed(source, [
    confirmed("Performance", "Secure application", "secure"),
  ]);
  const terms = r.claims.filter((c) => c.status === "Unclear");
  assert.deepEqual(
    terms.map((c) => c.value),
    ["fast", "scalable", "secure", "extremely easy to use"],
  );
  assert.ok(terms.every((c) => anchored(source, c.evidence[0])));
  assert.doesNotMatch(JSON.stringify(sections(r.claims)), /secure/i);
  assert.ok(
    r.questions.some((c) =>
      /response time and peak user load/.test(c.question!),
    ),
  );
});
test("distinct open features are not collapsed or added to scope", () => {
  const r = analyse("Maybe add meal plans. Maybe add a dashboard.");
  const lines = unresolved(r.claims).join("\n");
  assert.match(lines, /meal plans/);
  assert.match(lines, /dashboard/);
  assert.doesNotMatch(
    JSON.stringify(sections(r.claims)),
    /meal plans|dashboard/,
  );
});
