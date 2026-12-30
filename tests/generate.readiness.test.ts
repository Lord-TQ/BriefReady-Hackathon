import { test } from "node:test";
import assert from "node:assert/strict";
import { span } from "../src/extract";
import type { Claim } from "../src/types";
import { buildDependencyGraph } from "../src/generate/dependencies";
import { verifyClaims } from "../src/verify/qualityGate";
import { evaluateReadiness, identity } from "../src/generate/readiness";

const source = "Build a contact form and checkout flow. We need online sales.";

const makeClaims = (): Claim[] => [
  {
    id: "R01",
    category: "Feature",
    value: "Contact form",
    status: "Confirmed",
    reason: "",
    evidence: [span(source, source.indexOf("contact form"), "contact form")],
  },
  {
    id: "R02",
    category: "Feature",
    value: "Checkout flow",
    status: "Confirmed",
    reason: "",
    evidence: [span(source, source.indexOf("checkout flow"), "checkout flow")],
  },
  {
    id: "R03",
    category: "Constraint",
    value: "Payment provider",
    status: "Missing",
    reason: "Provider choice changes integration work.",
    question: "Which payment provider should we integrate?",
    evidence: [],
  },
];

test("missing approval keeps confirmed verified work in Awaiting approval", () => {
  const claims = makeClaims();
  const ver = verifyClaims(source, claims);
  const deps = buildDependencyGraph(claims);

  const ready = evaluateReadiness(claims, [], ver, deps);
  const contact = ready.find((r) => r.claimId === "R01")!;
  const checkout = ready.find((r) => r.claimId === "R02")!;

  assert.equal(contact.state, "Awaiting approval");
  assert.equal(checkout.state, "Blocked by dependency");
  assert.deepEqual(checkout.hardBlockers, ["R03"]);
});

test("blocked checkout never prevents an explicitly approved contact form from being Ready", () => {
  const claims = makeClaims();
  const ver = verifyClaims(source, claims);
  const deps = buildDependencyGraph(claims);

  const ready = evaluateReadiness(claims, [], ver, deps, {
    currentRevision: 2,
    approvals: [
      {
        targetId: "W-R01",
        identity: identity(claims[0]),
        revision: 2,
        approvedBy: "Client",
        approvedAt: "2026-12-30T14:00:00Z",
        status: "approved",
      },
      {
        targetId: "W-R02",
        identity: identity(claims[1]),
        revision: 2,
        approvedBy: "Client",
        approvedAt: "2026-12-30T14:00:00Z",
        status: "approved",
      },
    ],
  });

  assert.equal(
    ready.find((r) => r.claimId === "R01")!.state,
    "Ready for development",
  );
  assert.equal(
    ready.find((r) => r.claimId === "R02")!.state,
    "Blocked by dependency",
  );
});

test("stale or revoked approval fails closed back to Awaiting approval", () => {
  const claims = [makeClaims()[0]];
  const ver = verifyClaims(source, claims);
  const deps = buildDependencyGraph(claims);

  const stale = evaluateReadiness(claims, [], ver, deps, {
    currentRevision: 3,
    approvals: [
      {
        targetId: "R01",
        revision: 2,
        approvedBy: "Client",
        approvedAt: "2026-12-30T14:00:00Z",
        status: "approved",
      },
    ],
  });
  assert.equal(stale[0].state, "Awaiting approval");
  assert.match(stale[0].reason, /revision 2/i);

  const revoked = evaluateReadiness(claims, [], ver, deps, {
    currentRevision: 3,
    approvals: [
      {
        targetId: "R01",
        revision: 3,
        approvedBy: "Client",
        approvedAt: "2026-12-30T14:05:00Z",
        status: "revoked",
      },
    ],
  });
  assert.equal(revoked[0].state, "Awaiting approval");
});

test("excluded or failed-verification claims cannot become Ready even if approved", () => {
  const claims: Claim[] = [
    {
      id: "R01",
      category: "Exclusion",
      value: "No checkout",
      status: "Confirmed",
      reason: "",
      evidence: [span("No checkout.", 0, "No checkout")],
    },
    {
      id: "R02",
      category: "Feature",
      value: "Broken quote task",
      status: "Confirmed",
      reason: "",
      evidence: [{ quote: "does not exist", start: 0, end: 14 }],
    },
  ];
  const ver = verifyClaims("No checkout.", claims);
  const deps = buildDependencyGraph(claims, [
    { id: "W-R01", claimId: "R01", task: "No checkout", status: "Confirmed" },
    {
      id: "W-R02",
      claimId: "R02",
      task: "Broken quote task",
      status: "Confirmed",
    },
  ]);

  const ready = evaluateReadiness(
    claims,
    [
      { id: "W-R01", claimId: "R01", task: "No checkout", status: "Confirmed" },
      {
        id: "W-R02",
        claimId: "R02",
        task: "Broken quote task",
        status: "Confirmed",
      },
    ],
    ver,
    deps,
    {
      currentRevision: 1,
      approvals: [
        {
          targetId: "W-R01",
          revision: 1,
          approvedBy: "Client",
          approvedAt: "2026-12-30T14:00:00Z",
          status: "approved",
        },
        {
          targetId: "W-R02",
          revision: 1,
          approvedBy: "Client",
          approvedAt: "2026-12-30T14:00:00Z",
          status: "approved",
        },
      ],
    },
  );

  assert.equal(ready[0].state, "Verification failed");
  assert.equal(ready[1].state, "Verification failed");
});

test("latest approval history record wins when an approval is later revoked", () => {
  const claims = [makeClaims()[0]];
  const ver = verifyClaims(source, claims);
  const deps = buildDependencyGraph(claims);

  const ready = evaluateReadiness(claims, [], ver, deps, {
    currentRevision: 2,
    approvals: [
      {
        targetId: "W-R01",
        revision: 2,
        approvedBy: "Client",
        approvedAt: "2026-12-30T14:00:00Z",
        status: "approved",
      },
      {
        targetId: "W-R01",
        revision: 2,
        approvedBy: "Client",
        approvedAt: "2026-12-30T14:10:00Z",
        status: "revoked",
      },
    ],
  });

  assert.equal(ready[0].state, "Awaiting approval");
});
