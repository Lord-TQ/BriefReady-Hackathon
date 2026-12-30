import assert from "node:assert/strict";
import { test } from "node:test";
import { applyAnswers, asks } from "../src/answers";
import {
  buildDependencyGraph,
  type DependencyEdge,
} from "../src/generate/dependencies";
import { evaluateReadiness } from "../src/generate/readiness";
import { analyse } from "../src/pipeline";
import type { Claim, Result } from "../src/types";
import { verifyClaims } from "../src/verify/qualityGate";

const value = (r: Result) => (id: string) =>
  r.claims.find((c) => c.id === id)!.value;
// What holds up the task that contains these words, and what can wait.
function blockers(r: Result, words: RegExp) {
  const task = r.workItems!.find((w) => words.test(w.task));
  assert.ok(task, "no task for " + words);
  const { hardBlockers, softBlockers } = r.dependencies!.byTask[task.id];
  return {
    hard: hardBlockers.map(value(r)).sort(),
    soft: softBlockers.map(value(r)).sort(),
  };
}

test("each kind of job is held up by its own open decisions", () => {
  for (const [source, task, hard, soft] of [
    [
      "Build a website.",
      /website/,
      ["Page list", "Site features"],
      ["Content owner"],
    ],
    [
      "Build an online store.",
      /store/,
      ["Order delivery", "Page list", "Payment provider", "Site features"],
      ["Content owner"],
    ],
    [
      "Create a mobile app.",
      /app/,
      ["Platforms", "User accounts"],
      ["Store publishing"],
    ],
    [
      "Integrate our CRM with Mailchimp.",
      /CRM/,
      ["Data exchanged", "System access", "Update timing"],
      [],
    ],
    [
      "Add class booking.",
      /booking/,
      ["Booking rules", "Paying for bookings"],
      [],
    ],
    [
      "Build a sales dashboard.",
      /dashboard/,
      ["Data source", "Figures shown", "Who can see it"],
      [],
    ],
    [
      "Add an AI chatbot to our support page.",
      /chatbot/,
      ["Answer source"],
      ["AI running costs", "Unanswered questions"],
    ],
    ["Add Google login.", /login/, ["Account linking"], []],
    [
      "Migrate the database to Postgres.",
      /Postgres/,
      ["What moves across"],
      [],
    ],
    [
      "Automate the invoice emails.",
      /invoice/,
      ["What starts it"],
      ["Failed runs"],
    ],
    ["Optimise the slow gallery.", /gallery/, ["slow"], ["Where it is slow"]],
    [
      "Fix the login.",
      /login/,
      ["Expected behaviour", "Reproduction steps"],
      ["Affected environment"],
    ],
  ] as [string, RegExp, string[], string[]][])
    assert.deepEqual(blockers(analyse(source), task), { hard, soft }, source);
});

test("open decisions never hold up unrelated work", () => {
  const r = analyse(
    "Build an online store. Add a contact form. Show the products on the website. Fix the photo gallery.",
  );
  assert.deepEqual(blockers(r, /contact form/).hard, []);
  assert.ok(!blockers(r, /gallery/).hard.includes("Payment provider"));
  assert.ok(blockers(r, /store/).hard.includes("Payment provider"));
  // Generic questions about date and budget are not about one task.
  for (const { reason, hardBlockers } of Object.values(r.dependencies!.byTask))
    assert.ok(
      !hardBlockers.some((id) => /date|budget|criteria/i.test(value(r)(id))),
      reason,
    );
});

test("a half answer holds up the same work as no answer", () => {
  const maybe = analyse("Build an online store. Maybe use Stripe.");
  const provider = maybe.claims.find((c) => /Stripe/.test(c.value))!;
  assert.equal(provider.status, "Unclear");
  assert.ok(blockers(maybe, /store/).hard.includes(provider.value));

  const first = analyse("Create a mobile app.");
  const open = asks(first.claims.filter((c) => c.status !== "Confirmed"));
  const id = first.claims.find((c) => c.decision === "app.platforms")!.id;
  const unsure = applyAnswers(first, first.claims, open, {
    [id]: "Not sure yet",
  });
  assert.ok(unsure.dependencies!.byTask["W-R01"].hardBlockers.includes(id));
  const settled = applyAnswers(first, first.claims, open, {
    [id]: "Android and iOS",
  });
  assert.ok(!settled.dependencies!.byTask["W-R01"].hardBlockers.includes(id));
});

test("a quality holds up the work it describes, in the release it names", () => {
  const r = analyse(
    "Add a photo gallery. Optimise the search page. The search page must be fast.",
  );
  const fast = r.claims.find((c) => c.category === "Performance")!;
  assert.equal(fast.status, "Unclear");
  assert.ok(blockers(r, /search/).hard.includes(fast.value));
  assert.deepEqual(blockers(r, /gallery/), { hard: [], soft: [] });

  const phased = analyse(
    "Optimise the search page in phase one. Optimise the checkout in phase two. In phase two it must be fast.",
  );
  const later = phased.claims.find((c) => c.category === "Performance")!;
  assert.ok(!blockers(phased, /search/).hard.includes(later.value));
  assert.ok(blockers(phased, /checkout/).hard.includes(later.value));
});

const claim = (id: string, status: Claim["status"] = "Unclear"): Claim => ({
  id,
  category: "Scope",
  value: "Decision " + id,
  status,
  reason: "",
  evidence: [],
});
const form = {
  ...claim("T", "Confirmed"),
  category: "Feature" as const,
  value: "Contact form",
};
const edge = (from: string, to: string, hard = true): DependencyEdge => ({
  from,
  to,
  kind: to.startsWith("W-") ? "decision-to-task" : "decision-to-decision",
  why: from + to,
  hard,
});

test("a task lists every decision it waits for, direct or not", () => {
  const claims = [claim("A"), claim("B"), claim("C"), claim("D"), form];
  const graph = buildDependencyGraph(
    claims,
    [],
    [edge("A", "B"), edge("B", "C"), edge("C", "W-T"), edge("D", "W-T", false)],
  );
  const { directBlockers, indirectBlockers, hardBlockers, softBlockers } =
    graph.byTask["W-T"];
  assert.deepEqual(directBlockers, ["C", "D"]);
  assert.deepEqual(indirectBlockers, ["A", "B"]);
  assert.deepEqual(hardBlockers, ["A", "B", "C"]);
  assert.deepEqual(softBlockers, ["D"]);
  // Once the last decision is made, the ones behind it no longer matter.
  const settled = claims.map((c) =>
    c.id === "C" ? { ...c, status: "Confirmed" as const } : c,
  );
  const next = buildDependencyGraph(settled, [], graph.edges);
  assert.deepEqual(next.byTask["W-T"].hardBlockers, []);
});

test("the stricter of two edges counts, whichever came first", () => {
  const edges = [edge("A", "W-T", false), edge("A", "W-T")];
  for (const list of [edges, edges.toReversed()]) {
    const graph = buildDependencyGraph([claim("A"), form], [], list);
    assert.deepEqual(graph.byTask["W-T"].hardBlockers, ["A"]);
    assert.equal(graph.edges.length, 1);
    assert.equal(graph.edges[0].hard, true);
  }
});

test("a cycle never releases the work behind it", () => {
  const graph = buildDependencyGraph(
    [claim("A"), claim("B"), form],
    [],
    [edge("A", "B"), edge("B", "A"), edge("B", "W-T")],
  );
  assert.deepEqual(graph.byTask["W-T"].hardBlockers, ["A", "B"]);
  assert.equal(graph.cycles.length, 1);
});

test("an edge to something unknown is reported, and its task waits", () => {
  const claims = [
    { ...form, evidence: [{ quote: "Contact form", start: 0, end: 12 }] },
  ];
  const graph = buildDependencyGraph(
    claims,
    [],
    [edge("GONE", "W-T"), edge("T", "W-GONE"), edge("GONE", "ALSO")],
  );
  assert.equal(graph.invalid.length, 3);
  assert.equal(graph.edges.length, 0);
  const [task] = evaluateReadiness(
    claims,
    [],
    verifyClaims("Contact form", claims),
    graph,
  );
  assert.equal(task.state, "Blocked by dependency");
  assert.match(task.reason, /GONE/);
});

test("answers with several parts never give two tasks one id", () => {
  const first = analyse("Build a website for my shop.");
  const id = first.claims.find((c) => c.value === "Site features")!.id;
  const open = asks(first.claims.filter((c) => c.status !== "Confirmed"));
  const next = applyAnswers(first, first.claims, open, {
    [id]: "photo gallery and build a blog, contact form",
  });
  const ids = next.workItems!.map((task) => task.id);
  assert.equal(ids.length, 4);
  assert.equal(new Set(ids).size, 4);
});
