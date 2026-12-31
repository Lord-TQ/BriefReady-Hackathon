import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { conflictGroups } from "../src/pipeline";
import { anchored } from "../src/extract";

function review(source: string, left = "", right = "", reject: number[] = []) {
  return semantic(source, async (_, input) =>
    Object.hasOwn(input as object, "claims")
      ? { reject, omitted: false, disputes: left ? [{ left, right }] : [] }
      : [],
  );
}

test("review links a spec mismatch to both literal passages, never to agreed work", async () => {
  const left = "Spec requires PDF exports";
  const right = "Production returns CSV only";
  const source = "📋 " + left + ". " + right + ".";
  const result = await review(source, left, right);
  const groups = conflictGroups(result.claims);
  assert.equal(groups.length, 1);
  assert.deepEqual(
    groups[0].sides.map((c) => c.value),
    [left, right],
  );
  for (const c of groups[0].sides) {
    assert.equal(c.status, "Unclear");
    assert.ok(anchored(source, c.evidence[0]));
  }
});

test("unsupported, repeated, superseded or different-phase passages cannot open a dispute", async () => {
  for (const [source, left, right] of [
    ["Use red. Use blue.", "Use red", "Use orange"],
    ["Use red. Use red. Use blue.", "Use red", "Use blue"],
    ["Use red. Correction: Use blue.", "Use red", "Use blue"],
    [
      "Use red in phase one. Use blue in phase two.",
      "Use red in phase one",
      "Use blue in phase two",
    ],
    ["Use red buttons.", "Use red", "red buttons"],
  ]) {
    const result = await review(source, left, right);
    assert.equal(conflictGroups(result.claims).length, 0, source);
  }
});

test("explicit prohibitions omitted at extraction still require independent approval", async () => {
  const text = "We must not store passwords in logs.";
  const accepted = await review(text);
  assert.ok(
    accepted.claims.some(
      (c) => c.category === "Exclusion" && c.status === "Confirmed",
    ),
  );
  const rejected = await review(text, "", "", [0]);
  assert.ok(
    !rejected.claims.some(
      (c) => c.category === "Exclusion" && c.status === "Confirmed",
    ),
  );
});

test("formatting, optional work and questions are not confirmed exclusions", async () => {
  const result = await review(
    "Do not use markdown code fences. We do not need to decide now. Is this out of scope?",
  );
  assert.ok(
    !result.claims.some(
      (c) => c.category === "Exclusion" && c.status === "Confirmed",
    ),
  );
});

test("a fallback threshold and target can coexist", async () => {
  const left = "Aim for 5 minutes downtime";
  const right = "Roll back after 10 minutes";
  const result = await review(left + ". " + right + ".", left, right);
  assert.equal(conflictGroups(result.claims).length, 0);
});

test("an explicitly cancelled plan is an exclusion", async () => {
  const result = await review("The plan to retain phone numbers is now void.");
  assert.ok(
    result.claims.some(
      (c) => c.category === "Exclusion" && c.status === "Confirmed",
    ),
  );
});

test("review recovery cannot reintroduce formatting as excluded work", async () => {
  const result = await semantic(
    "Build a storefront. Do not use markdown code fences.",
    async (_, input) =>
      Object.hasOwn(input as object, "claims")
        ? { reject: [], omitted: true }
        : [],
  );
  assert.ok(
    !result.claims.some(
      (c) => c.category === "Exclusion" && /markdown/i.test(c.value),
    ),
  );
});

import { inferDependencyEdges } from "../src/generate/dependencies";
import type { Claim } from "../src/types";

test("trade-offs are questions, but resolved ones remain closed", async () => {
  const trade = "trade-off between visual fidelity and compression efficiency.";
  assert.equal(
    conflictGroups((await review("Review the " + trade)).claims).length,
    1,
  );
  assert.equal(
    conflictGroups((await review("We settled the " + trade)).claims).length,
    0,
  );
});

test("approval gates stay conditional and keep their evidence", async () => {
  const source = "We cannot proceed until the board approves.";
  const c = (await review(source)).claims.find(
    (c) => c.category === "Exclusion",
  );
  assert.equal(c?.status, "Unclear");
  assert.equal(c?.evidence[0].quote, source.slice(0, -1));
});

test("a withdrawn feature is excluded after review", async () => {
  const result = await review("Public voting is no longer in scope.");
  assert.ok(
    result.claims.some(
      (c) => c.category === "Exclusion" && c.status === "Confirmed",
    ),
  );
});

test("only the task with the named prerequisite gets an advisory edge", async () => {
  const source = "Catalog migration depends on access to the archive.";
  const { claims } = await review(source);
  const decision = claims.find((c) => c.value === source.slice(0, -1));
  assert.ok(decision);
  const edges = inferDependencyEdges(
    claims,
    [
      {
        id: "A",
        claimId: "D1",
        task: "Catalog migration",
        status: "Confirmed",
      },
      { id: "B", claimId: "D2", task: "Design brochure", status: "Confirmed" },
    ],
    source,
  ).filter((e) => e.from === decision.id);
  assert.deepEqual(
    edges.map((e) => [e.to, e.hard]),
    [["A", false]],
  );
});

test("generic prerequisites cannot bind to two unrelated tasks or a later release", async () => {
  const tasks = [
    {
      id: "A",
      claimId: "D1",
      task: "Search phase one",
      status: "Confirmed" as const,
    },
    {
      id: "B",
      claimId: "D2",
      task: "Design brochure",
      status: "Confirmed" as const,
    },
  ];
  for (const text of [
    "Dependencies on partner approval",
    "Search phase two depends on partner approval",
    "Search does not depend on partner approval",
  ]) {
    const c: Claim = {
      category: "Constraint",
      id: "C1",
      status: "Unclear",
      value: text,
      reason: "",
      evidence: [{ start: 0, end: text.length, quote: text }],
    };
    assert.equal(inferDependencyEdges([c], tasks, text).length, 0);
  }
});

test("repeated terms retain their trade-off context", async () => {
  const r = await review("Review the trade-off between visual fidelity and compression. Keep visual fidelity in mind.");
  assert.equal(conflictGroups(r.claims).length, 1);
});

test("doing the prerequisite is not prohibited by a release gate", async () => {
  const source = "We cannot proceed until the application is identified.";
  const quote = "the application is identified";
  const r = await semantic(source, async (_, input) =>
    Object.hasOwn(input as object, "claims")
      ? { reject: [], omitted: false }
      : [{ category: "Deliverable", value: quote, quote, status: "Unclear", reason: "Needs review", question: "Which application?" }],
  );
  assert.equal(conflictGroups(r.claims).length, 0);
  assert.ok(r.claims.some(c => c.value === quote));
});

test("a stated specification mismatch is open but a hypothetical one is not", async () => {
  const source="The export format conflicts with the published specification.";
  const result=await review(source);
  assert.equal(conflictGroups(result.claims).length,1);
  const edges=inferDependencyEdges(result.claims,[{id:"T",claimId:"X",task:"Validate all output formats",status:"Confirmed"}],source);
  assert.ok(edges.some(e=>!e.hard&&e.to==="T"));
  const hypothetical=await review("Check whether the export format conflicts with the published specification.");
  assert.equal(conflictGroups(hypothetical.claims).length,0);
});

test("translated exclusions retain source offsets", async () => {
  const source="禁止删除文件 (Files must not be deleted).";
  const r=await review(source);
  assert.ok(r.claims.some(c=>c.category==="Exclusion" && c.evidence.some(e=>anchored(source,e))));
});
