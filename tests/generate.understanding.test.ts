import assert from "node:assert/strict";
import { test } from "node:test";
import { analyse } from "../src/pipeline";
import { applyAnswers } from "../src/answers";
import { anchored, span } from "../src/extract";
import {
  understandingChecks,
  respondToUnderstanding,
} from "../src/generate/understanding";
import { verifyClaims } from "../src/verify/qualityGate";
import type { Claim } from "../src/types";

test("understanding checks keep independent requirements and exclusions separate", () => {
  const result = analyse(
    "Add a photo gallery. Add a contact form. No online payments.",
  );
  const checks = result.understandingChecks!;
  for (const category of ["Feature", "Exclusion"])
    assert.ok(checks.some((c) => c.category === category));
  assert.ok(
    checks.every(
      (c) => c.requirementIds.length === 1 && c.status === "awaiting_response",
    ),
  );
  assert.ok(
    checks.every((c) => c.evidence.every((e) => anchored(result.source, e))),
  );
  assert.ok(
    checks
      .find((c) => c.category === "Exclusion")!
      .statement.includes("No online payments"),
  );
  assert.equal(
    checks.length,
    result.claims.filter((c) => c.status !== "Missing").length,
  );
});

test("partial corrections record feedback while leaving other checks and source untouched", () => {
  const result = analyse("Add a photo gallery. Add a contact form.");
  const before = structuredClone(result);
  const checks = result.understandingChecks!;
  const first = checks[0];
  const response = respondToUnderstanding(
    checks,
    first.id,
    {
      outcome: "correct_with_changes",
      correction: "Only show the spring collection.",
    },
    result.claims,
  );
  assert.equal(response.requiresReconciliation, true);
  assert.deepEqual(response.affectedRequirementIds, first.requirementIds);
  assert.equal(response.checks[0].status, "correct_with_changes");
  assert.equal(
    response.checks[0].history[0].correction,
    "Only show the spring collection.",
  );
  assert.deepEqual(response.checks.slice(1), checks.slice(1));
  assert.deepEqual(result, before);
});

test("confirming understanding never grants scope approval or clears verification", () => {
  const result = analyse("Add a contact form.");
  const confirmed = respondToUnderstanding(
    result.understandingChecks!,
    result.understandingChecks![0].id,
    { outcome: "correct" },
    result.claims,
  );
  assert.equal(confirmed.requiresReconciliation, false);
  assert.equal(confirmed.requiresScopeApproval, true);
  assert.ok(
    result.readiness!.every((t) => t.state !== "Ready for development"),
  );
  const unresolved = analyse("Maybe add checkout in phase two.");
  const check = unresolved.understandingChecks![0];
  assert.match(check.statement, /unresolved/);
  assert.ok(check.evidence.some((e) => /Maybe|phase two/.test(e.quote)));
  const answer = respondToUnderstanding(
    unresolved.understandingChecks!,
    check.id,
    { outcome: "correct" },
    unresolved.claims,
  );
  assert.equal(answer.requiresReconciliation, true);
  assert.equal(answer.checks[0].verificationStatus, check.verificationStatus);
});

test("rejection and indecision remain feedback with a history", () => {
  const result = analyse("Add a contact form.");
  const checks = result.understandingChecks!;
  const rejected = respondToUnderstanding(
    checks,
    checks[0].id,
    { outcome: "incorrect" },
    result.claims,
  );
  const undecided = respondToUnderstanding(
    rejected.checks,
    checks[0].id,
    { outcome: "undecided" },
    result.claims,
  );
  assert.deepEqual(
    undecided.checks[0].history.map((r) => r.outcome),
    ["incorrect", "undecided"],
  );
  assert.equal(undecided.requiresReconciliation, true);
  assert.throws(() =>
    respondToUnderstanding(
      checks,
      checks[0].id,
      { outcome: "correct_with_changes", correction: " " },
      result.claims,
    ),
  );
  assert.throws(() =>
    respondToUnderstanding(
      checks,
      "unknown",
      { outcome: "correct" },
      result.claims,
    ),
  );
});

test("responses to changed requirements are rejected even when IDs are reused", () => {
  const result = analyse("Add a contact form.");
  const checks = result.understandingChecks!;
  const modified = result.claims.map((c) =>
    c.id === checks[0].requirementIds[0]
      ? { ...c, value: "Contact form with file upload" }
      : c,
  );
  assert.throws(
    () =>
      respondToUnderstanding(
        checks,
        checks[0].id,
        { outcome: "correct" },
        modified,
      ),
    /changed/,
  );
  const refreshed = applyAnswers(result, result.claims, [], {});
  assert.ok(
    refreshed.understandingChecks!.every(
      (c) => c.status === "awaiting_response" && !c.history.length,
    ),
  );
});

test("unsupported interpretations are not restated as client intentions", () => {
  const source = "Build a catalogue.";
  const claim: Claim = {
    id: "R01",
    category: "Feature",
    value: "Automatic refunds",
    status: "Confirmed",
    reason: "",
    evidence: [span(source, 0, source)],
  };
  const checks = understandingChecks(
    source,
    [claim],
    verifyClaims(source, [claim]),
  );
  assert.equal(checks.length, 1);
  assert.doesNotMatch(checks[0].statement, /Automatic refunds/);
  assert.match(checks[0].statement, /Build a catalogue/);
  const feedback = respondToUnderstanding(
    checks,
    checks[0].id,
    { outcome: "correct" },
    [claim],
  );
  assert.equal(feedback.requiresReconciliation, true);
});
