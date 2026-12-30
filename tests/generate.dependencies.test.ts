import { test } from "node:test";
import assert from "node:assert/strict";
import type { Claim } from "../src/types";
import { buildDependencyGraph } from "../src/generate/dependencies";

const claim = (
  partial: Partial<Claim> & Pick<Claim, "id" | "category" | "value" | "status">,
): Claim => ({
  evidence: [],
  reason: "",
  ...partial,
});

test("links sales and payment decisions to checkout without blocking unrelated contact form", () => {
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Feature",
      value: "Contact form",
      status: "Confirmed",
    }),
    claim({
      id: "R02",
      category: "Feature",
      value: "Checkout flow",
      status: "Confirmed",
    }),
    claim({
      id: "R03",
      category: "Scope",
      value: "Online sales",
      status: "Missing",
      question: "Should visitors buy online or only browse?",
    }),
    claim({
      id: "R04",
      category: "Constraint",
      value: "Payment provider",
      status: "Missing",
      question: "Which payment provider should we integrate?",
    }),
  ];

  const graph = buildDependencyGraph(claims);
  assert.deepEqual(graph.byDecision["R03"].blockedDecisions, ["R04"]);
  assert.deepEqual(graph.byDecision["R03"].blockedTasks, ["W-R02"]);
  assert.deepEqual(graph.byTask["W-R01"].hardBlockers, []);
  assert.deepEqual(graph.byTask["W-R02"].hardBlockers, ["R03", "R04"]);
  assert.ok(graph.boosts.get("R03")!.score > graph.boosts.get("R04")!.score);
});

test("counts transitively blocked tasks once and deduplicates duplicate edges", () => {
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Feature",
      value: "Checkout",
      status: "Confirmed",
    }),
    claim({
      id: "R02",
      category: "Scope",
      value: "Online sales",
      status: "Missing",
    }),
    claim({
      id: "R03",
      category: "Constraint",
      value: "Payment provider",
      status: "Missing",
    }),
  ];
  const extraEdges = [
    {
      from: "R02",
      to: "R03",
      kind: "decision-to-decision" as const,
      why: "Duplicate",
      hard: true,
    },
    {
      from: "R02",
      to: "W-R01",
      kind: "decision-to-task" as const,
      why: "Duplicate",
      hard: true,
    },
  ];

  const graph = buildDependencyGraph(claims, [], extraEdges);
  assert.deepEqual(graph.byDecision["R02"].blockedTasks, ["W-R01"]);
  const r02ToW01 = graph.edges.filter(
    (e) => e.from === "R02" && e.to === "W-R01",
  );
  assert.equal(r02ToW01.length, 1);
  assert.equal(graph.cycles.length, 0);
});

test("detects cycles safely without infinite recursion", () => {
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Scope",
      value: "Decision A",
      status: "Unclear",
    }),
    claim({
      id: "R02",
      category: "Scope",
      value: "Decision B",
      status: "Unclear",
    }),
    claim({
      id: "R03",
      category: "Feature",
      value: "Checkout",
      status: "Confirmed",
    }),
  ];
  const graph = buildDependencyGraph(
    claims,
    [],
    [
      {
        from: "R01",
        to: "R02",
        kind: "decision-to-decision",
        why: "A needs B",
        hard: true,
      },
      {
        from: "R02",
        to: "R01",
        kind: "decision-to-decision",
        why: "B needs A",
        hard: true,
      },
      {
        from: "R02",
        to: "W-R03",
        kind: "decision-to-task",
        why: "B blocks checkout",
        hard: true,
      },
    ],
  );

  assert.ok(graph.cycles.length >= 1);
  assert.equal(graph.byDecision["R01"].hasCycle, true);
  assert.equal(graph.byDecision["R02"].hasCycle, true);
  assert.deepEqual(graph.byDecision["R01"].blockedTasks, ["W-R03"]);
  assert.match(graph.byDecision["R01"].reason, /cycle/i);
});

test("keeps performance targets blocking dashboard optimization and account linking blocking Google login", () => {
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Feature",
      value: "Add Google login",
      status: "Confirmed",
    }),
    claim({
      id: "R02",
      category: "Feature",
      value: "Fix slow loading dashboard",
      status: "Confirmed",
    }),
    claim({
      id: "R03",
      category: "Scope",
      value: "Account linking",
      status: "Missing",
    }),
    claim({
      id: "R04",
      category: "Performance",
      value: "fast",
      status: "Unclear",
      reason: "No measurable criterion.",
    }),
  ];

  const graph = buildDependencyGraph(claims);
  assert.deepEqual(graph.byTask["W-R01"].hardBlockers, ["R03"]);
  assert.deepEqual(graph.byTask["W-R02"].hardBlockers, ["R04"]);
});

test("missing File formats Deliverable claim blocks logo export tasks", () => {
  const claims: Claim[] = [
    claim({
      id: "R01",
      category: "Deliverable",
      value: "Design one square logo",
      status: "Confirmed",
    }),
    claim({
      id: "R02",
      category: "Deliverable",
      value: "File formats",
      status: "Missing",
    }),
  ];

  const graph = buildDependencyGraph(claims);
  assert.deepEqual(graph.byTask["W-R01"].hardBlockers, ["R02"]);
  assert.deepEqual(graph.byDecision["R02"].blockedTasks, ["W-R01"]);
});

test("hard path revisits a decision first reached through a soft path", () => {
  const claims: Claim[] = [
    claim({
      id: "A",
      category: "Scope",
      value: "Decision A",
      status: "Unclear",
    }),
    claim({
      id: "B",
      category: "Scope",
      value: "Decision B",
      status: "Unclear",
    }),
    claim({
      id: "C",
      category: "Scope",
      value: "Decision C",
      status: "Unclear",
    }),
    claim({
      id: "T",
      category: "Feature",
      value: "Checkout",
      status: "Confirmed",
    }),
  ];

  const graph = buildDependencyGraph(
    claims,
    [],
    [
      {
        from: "A",
        to: "B",
        kind: "decision-to-decision",
        why: "soft link",
        hard: false,
      },
      {
        from: "A",
        to: "C",
        kind: "decision-to-decision",
        why: "hard link",
        hard: true,
      },
      {
        from: "C",
        to: "B",
        kind: "decision-to-decision",
        why: "hard link",
        hard: true,
      },
      {
        from: "B",
        to: "W-T",
        kind: "decision-to-task",
        why: "blocks task",
        hard: true,
      },
    ],
  );

  assert.deepEqual(graph.byDecision["A"].blockedTasks, ["W-T"]);
});

test("marks every decision belonging to a strongly connected cycle component", () => {
  const claims: Claim[] = [
    claim({
      id: "A",
      category: "Scope",
      value: "Decision A",
      status: "Unclear",
    }),
    claim({
      id: "B",
      category: "Scope",
      value: "Decision B",
      status: "Unclear",
    }),
    claim({
      id: "C",
      category: "Scope",
      value: "Decision C",
      status: "Unclear",
    }),
  ];

  const graph = buildDependencyGraph(
    claims,
    [],
    [
      {
        from: "A",
        to: "B",
        kind: "decision-to-decision",
        why: "A->B",
        hard: true,
      },
      {
        from: "B",
        to: "A",
        kind: "decision-to-decision",
        why: "B->A",
        hard: true,
      },
      {
        from: "A",
        to: "C",
        kind: "decision-to-decision",
        why: "A->C",
        hard: true,
      },
      {
        from: "C",
        to: "B",
        kind: "decision-to-decision",
        why: "C->B",
        hard: true,
      },
    ],
  );

  assert.equal(graph.byDecision["A"].hasCycle, true);
  assert.equal(graph.byDecision["B"].hasCycle, true);
  assert.equal(graph.byDecision["C"].hasCycle, true);
});
