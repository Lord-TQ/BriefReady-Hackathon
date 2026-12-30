import assert from "node:assert/strict";
import { test } from "node:test";
import { span } from "../src/extract";
import { buildDependencyGraph } from "../src/generate/dependencies";
import {
  evaluateReadiness,
  identity,
  type ApprovalRecord,
  type EvaluateReadinessOptions,
} from "../src/generate/readiness";
import type { Claim } from "../src/types";
import { verifyClaims } from "../src/verify/qualityGate";

const source = "Build a contact form. Add a photo gallery.";
const claim = (id: string, value: string, quote: string): Claim => ({
  id,
  category: "Feature",
  value,
  status: "Confirmed",
  reason: "",
  evidence: [span(source, source.indexOf(quote), quote)],
});
const form = claim("R01", "Contact form", "Build a contact form");
const gallery = claim("R02", "Photo gallery", "Add a photo gallery");
const task = (c: Claim, changes = {}) => ({
  id: "W-" + c.id,
  claimId: c.id,
  task: c.value,
  status: c.status,
  ...changes,
});
const now = Date.parse("2027-01-02T00:00:00Z");
const approve = (changes: Partial<ApprovalRecord> = {}): ApprovalRecord => ({
  targetId: "R01",
  identity: identity(form),
  project: "shop",
  revision: 4,
  approvedBy: "the client",
  approvedAt: "2027-01-01T10:00:00Z",
  status: "approved",
  ...changes,
});
function check(
  approvals: ApprovalRecord[],
  {
    claims = [form],
    tasks = claims.map((c) => task(c)),
    graph = buildDependencyGraph(claims, tasks) as Parameters<
      typeof evaluateReadiness
    >[3],
    ...options
  }: {
    claims?: Claim[];
    tasks?: ReturnType<typeof task>[];
    graph?: Parameters<typeof evaluateReadiness>[3];
  } & EvaluateReadinessOptions = {},
) {
  return evaluateReadiness(claims, tasks, verifyClaims(source, claims), graph, {
    currentRevision: 4,
    project: "shop",
    approvals,
    now,
    ...options,
  })[0];
}
const ready = "Ready for development";
const waiting = "Awaiting approval";

test("one current approval of the task or its requirement is enough", () => {
  assert.equal(check([approve()]).state, ready);
  assert.equal(check([approve({ targetId: "W-R01" })]).state, ready);
  assert.equal(check([]).state, waiting);
});

test("a refused requirement blocks its tasks, even ones approved later", () => {
  const later = "2027-01-01T12:00:00Z";
  for (const status of ["revoked", "rejected"] as const) {
    const { state, reason } = check([
      approve({ targetId: "W-R01", approvedAt: later }),
      approve({ status }),
    ]);
    assert.equal(state, waiting);
    assert.match(reason, new RegExp(status));
    // The other way round too.
    const own = check([approve(), approve({ targetId: "W-R01", status })]);
    assert.equal(own.state, waiting);
    // Approving the requirement again lifts it. A tie does not.
    assert.equal(
      check([approve({ status }), approve({ approvedAt: later })]).state,
      ready,
    );
    assert.equal(check([approve({ status }), approve()]).state, waiting);
    assert.equal(check([approve(), approve({ status })]).state, waiting);
  }
});

test("an approval record that cannot be read never counts", () => {
  for (const changes of [
    { approvedAt: "" },
    { approvedAt: "yesterday" },
    { approvedAt: "2027-13-40T10:00:00Z" },
    { approvedAt: "2027" },
    { approvedAt: "2028-01-01T10:00:00Z" },
    { approvedBy: " " },
    { revision: NaN },
    { status: "maybe" as "approved" },
  ]) {
    const { state } = check([approve(changes)]);
    assert.equal(state, waiting, JSON.stringify(changes));
    // Nor is it skipped in favour of an older approval.
    const both = check([approve(), approve({ status: "revoked", ...changes })]);
    assert.equal(both.state, waiting, JSON.stringify(changes));
  }
});

test("an approval counts only for the same wording, revision and project", () => {
  // A new analysis gave this requirement the number of an approved one.
  const reused = { ...gallery, id: "R01" };
  const { state, reason } = check([approve()], { claims: [reused] });
  assert.equal(state, waiting);
  assert.match(reason, /earlier version/);
  for (const [name, record, options] of [
    ["revision", approve({ revision: 3 }), {}],
    ["project", approve({ project: "other" }), {}],
    ["no project", approve({ project: undefined }), {}],
    ["no wording", approve({ identity: undefined }), {}],
    ["unknown revision", approve(), { currentRevision: undefined }],
  ] as const)
    assert.equal(check([record], options).state, waiting, name);
});

test("missing or unclear task details stop work, whatever was approved", () => {
  for (const [name, options, state] of [
    [
      "unclear task",
      { tasks: [task(form, { status: "Unclear" })] },
      "Awaiting clarification",
    ],
    [
      "different task",
      { tasks: [task(form, { task: "Stripe checkout" })] },
      "Verification failed",
    ],
    [
      "larger task",
      { tasks: [task(form, { task: "Contact form with file upload" })] },
      "Verification failed",
    ],
    [
      "unknown requirement",
      { tasks: [task(form, { claimId: "R99" })] },
      "Verification failed",
    ],
    [
      "two requirements with one id",
      { claims: [form, { ...gallery, id: "R01" }] },
      "Verification failed",
    ],
    [
      "no dependency details",
      { graph: { byTask: {} } },
      "Blocked by dependency",
    ],
    [
      "rejected finding",
      {
        claims: [
          { ...form, status: "Unclear" as const, withheld: "failed" as const },
        ],
      },
      "Awaiting clarification",
    ],
  ] as const)
    assert.equal(
      check([approve(), approve({ targetId: "W-R01" })], options as never)
        .state,
      state,
      name,
    );
});

test("a dependency summary for different work cannot release an approved task", () => {
  for (const changes of [{ taskId: "W-R02" }, { claimId: "R02" }]) {
    const graph = buildDependencyGraph([form]);
    Object.assign(graph.byTask["W-R01"], changes);
    const result = check([approve()], { graph });
    assert.equal(result.state, "Blocked by dependency");
    assert.match(result.reason, /Dependency information/);
  }
});

test("one unapproved requirement does not hold up another", () => {
  const claims = [form, gallery];
  const tasks = claims.map((c) => task(c));
  const states = evaluateReadiness(
    claims,
    tasks,
    verifyClaims(source, claims),
    buildDependencyGraph(claims, tasks),
    { currentRevision: 4, project: "shop", approvals: [approve()], now },
  ).map((t) => t.state);
  assert.deepEqual(states, [ready, waiting]);
});
