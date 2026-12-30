import assert from "node:assert/strict";
import { test } from "node:test";
import { analyse, tasks } from "../src/pipeline";
import { applyAnswers } from "../src/answers";
import { anchored, span } from "../src/extract";
import {
  recommend,
  chooseRecommendation,
  resolveAssumption,
} from "../src/generate/recommendations";
import { verifyClaims } from "../src/verify/qualityGate";
import type { Claim } from "../src/types";

test("contact advice has real evidence, trade-offs and pending assumptions", () => {
  const result = analyse("Add a contact form.");
  const advice = result.recommendations!;
  assert.equal(advice.length, 1);
  assert.equal(advice[0].status, "suggested");
  assert.equal(advice[0].requiresScopeApproval, true);
  assert.ok(advice[0].alternatives.length > 1);
  assert.ok(
    advice[0].alternatives.every(
      (o) => o.benefit && o.limitation && o.complexity,
    ),
  );
  assert.ok(advice[0].evidence.every((e) => anchored(result.source, e.span)));
  assert.deepEqual(advice[0].requirementIds, [tasks(result.claims)[0].id]);
  assert.equal(result.assumptions![0].status, "pending");
  assert.equal(result.assumptions![0].recommendationId, advice[0].id);
});

test("unsupported work and irrelevant jobs do not produce recommendations", () => {
  const source = "Design a logo.";
  const fake: Claim = {
    id: "R01",
    category: "Feature",
    value: "Contact form",
    status: "Confirmed",
    reason: "",
    evidence: [span(source, 0, source)],
  };
  assert.deepEqual(recommend([fake], verifyClaims(source, [fake])), {
    recommendations: [],
    assumptions: [],
  });
  assert.deepEqual(analyse(source).recommendations, []);
  assert.deepEqual(analyse("No contact form.").recommendations, []);
});

test("recommendation choices respect exclusions", () => {
  const result = analyse("Add a contact form. No WhatsApp.");
  assert.ok(result.recommendations!.length);
  assert.ok(
    result.recommendations!.every((r) =>
      r.alternatives.every((o) => !/WhatsApp/i.test(o.solution)),
    ),
  );
});

test("login advice requires verified existing authentication context", () => {
  const source = "Existing email login. Add Google login.";
  const claims: Claim[] = [
    {
      id: "C",
      category: "Context",
      value: "Existing email login",
      status: "Confirmed",
      reason: "",
      evidence: [span(source, 0, "Existing email login")],
    },
    {
      id: "F",
      category: "Feature",
      value: "Add Google login",
      status: "Confirmed",
      reason: "",
      evidence: [span(source, source.indexOf("Add"), "Add Google login")],
    },
  ];
  const verified = verifyClaims(source, claims);
  const advice = recommend(claims, verified);
  assert.equal(advice.recommendations.length, 1);
  assert.match(advice.recommendations[0].requiredDecision, /coexist.*replace/);
  assert.equal(advice.recommendations[0].evidence.length, 2);
  assert.equal(recommend(claims.slice(1), verified).recommendations.length, 0);
});

test("advice decisions never confirm scope, settle assumptions or authorize tasks", () => {
  const result = analyse("Add a contact form.");
  const before = structuredClone(result);
  const advice = {
    recommendations: result.recommendations!,
    assumptions: result.assumptions!,
  };
  const selected = chooseRecommendation(
    advice,
    advice.recommendations[0].id,
    "selected",
  );
  assert.equal(selected.recommendations[0].status, "selected");
  assert.equal(selected.assumptions[0].status, "pending");
  const resolved = resolveAssumption(
    selected,
    selected.assumptions[0].id,
    "confirmed",
  );
  assert.equal(resolved.assumptions[0].status, "confirmed");
  assert.equal(resolved.recommendations[0].requiresScopeApproval, true);
  assert.deepEqual(result, before);
  assert.ok(
    result.readiness!.every((t) => t.state !== "Ready for development"),
  );
  assert.equal(
    chooseRecommendation(advice, advice.recommendations[0].id, "rejected")
      .recommendations[0].status,
    "rejected",
  );
});

test("performance advice promises investigation, not unmeasured improvements", () => {
  const result = analyse("Optimise the slow dashboard.");
  assert.ok(result.recommendations!.some((r) => /Measure/.test(r.solution)));
  assert.ok(
    !/\d+%|guarantee|\$|₹/.test(JSON.stringify(result.recommendations)),
  );
  const refreshed = applyAnswers(result, result.claims, [], {});
  assert.deepEqual(refreshed.recommendations, result.recommendations);
  assert.deepEqual(refreshed.assumptions, result.assumptions);
});
