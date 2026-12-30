import assert from "node:assert/strict";
import { test } from "node:test";
import { applyAnswers, asks } from "../src/answers";
import { localExtract, span } from "../src/extract";
import { analyse, sections, tasks, unresolved } from "../src/pipeline";
import type { Category, Claim } from "../src/types";
import { eligible, standing } from "../src/verify/eligibility";
import { verifyClaims } from "../src/verify/qualityGate";
import { analysed, serve } from "./service";

const source = "Build a contact form. Deadline 30 January 2027. Budget $900.";
const claim = (quote: string, category: Category, value: string): Claim => ({
  id: "",
  category,
  value,
  status: "Confirmed",
  reason: "",
  evidence: [span(source, source.indexOf(quote), quote)],
});
// What a careless model could return: one good finding and three bad ones.
const mixed = () => ({
  claims: [
    claim("Build a contact form", "Feature", "Contact form"),
    claim("Build a contact form", "Feature", "Stripe checkout"),
    claim("Deadline 30 January 2027", "Timeline", "1 January 2027"),
    claim("Budget $900", "Budget", "$9,000"),
  ],
  warnings: [],
});
const text = (claims: Claim[]) =>
  sections(claims)
    .map((s) => s.title + "\n" + s.body)
    .join("\n");

test("unsupported findings never reach the brief or checklist, but stay visible", () => {
  for (const mode of ["Local rules", "Gemini + evidence checks"]) {
    const { claims, verification, readiness } = analyse(source, mixed(), mode);
    assert.deepEqual(
      tasks(claims).map((c) => c.value),
      ["Contact form"],
    );
    assert.doesNotMatch(text(claims), /Stripe|1 January|9,000/);
    const open = unresolved(claims).join("\n");
    for (const value of ["Stripe checkout", "1 January 2027", "$9,000"]) {
      const found = claims.find((c) => c.value === value)!;
      assert.equal(found.status, "Unclear");
      assert.equal(found.withheld, "failed");
      assert.ok(found.reason && found.question);
      assert.equal(verification!.byClaim[found.id].status, "failed");
      assert.ok(open.includes(value + " — Not verified."), open);
    }
    const work = Object.fromEntries(
      readiness!.map((task) => [task.title, task.state]),
    );
    assert.equal(work["Stripe checkout"], "Verification failed");
    assert.equal(work["Contact form"], "Awaiting approval");
  }
});

test("an answer settles a rejected finding without keeping its wrong value", () => {
  const first = analyse(source, mixed());
  const wrong = first.claims.find((c) => c.value === "Stripe checkout")!;
  assert.doesNotMatch(wrong.question!, /Stripe/);
  const open = asks(first.claims.filter((c) => c.status !== "Confirmed"));
  const next = applyAnswers(first, first.claims, open, {
    [wrong.id]: "Only a contact form with name and email",
  });
  const settled = next.claims.find((c) => c.id === wrong.id)!;
  assert.ok(eligible(settled), settled.reason);
  assert.doesNotMatch(settled.value, /Stripe/);
  assert.ok(tasks(next.claims).includes(settled));
});

test("an answer cannot confirm more than the client wrote", () => {
  const first = analyse("Maybe add online booking. Budget $900.");
  const open = asks(first.claims.filter((c) => c.status !== "Confirmed"));
  const booking = first.claims.find((c) => /booking/.test(c.value))!;
  const next = applyAnswers(first, first.claims, open, {
    [booking.id]: "No booking please",
  });
  assert.ok(!tasks(next.claims).some((c) => /booking/i.test(c.value)));
});

test("a later, clearer answer replaces a vague one", () => {
  const first = analyse("Build a website for my shop.");
  const ask = (r: typeof first) =>
    asks(r.claims.filter((c) => c.status !== "Confirmed"));
  const id = first.claims.find((c) => c.category === "Budget")!.id;
  const vague = applyAnswers(first, first.claims, ask(first), {
    [id]: "around 20000",
  });
  assert.equal(vague.claims.find((c) => c.id === id)!.status, "Unclear");
  const exact = applyAnswers(vague, vague.claims, ask(vague), {
    [id]: "₹20,000",
  });
  assert.match(text(exact.claims), /Budget\n₹20,000/);
});

test("the client's confirmation, the evidence and approval are separate facts", () => {
  const { claims } = analyse(source, mixed());
  const checks = verifyClaims(source, claims);
  const good = claims.find((c) => c.value === "Contact form")!;
  const bad = claims.find((c) => c.value === "Stripe checkout")!;
  assert.deepEqual(standing(good, checks, false, false), {
    confirmed: true,
    grounded: true,
    verified: true,
    approved: false,
    ready: false,
  });
  // Approval cannot make up for a finding that the quote does not support.
  assert.deepEqual(standing(bad, checks, true, true), {
    confirmed: false,
    grounded: true,
    verified: false,
    approved: false,
    ready: false,
  });
});

test("the server freezes only supported findings for the client", async (t) => {
  const state = analysed(source);
  const contact = state.result.claims.find((c) => c.category === "Feature")!;
  // A browser saves a finding as confirmed that its quote does not support.
  state.result.claims.push({
    ...contact,
    id: "R50",
    value: "Stripe checkout",
  });
  const { owner, client, records, at } = await serve(t, ":memory:", state);
  const { version } = (await owner("GET", at)).body;
  await owner("POST", records, { kind: "scope", title: "Scope", version });
  const { content } = (await client("GET", records + "/1")).body;
  assert.doesNotMatch(JSON.stringify(content.brief), /Stripe/);
  assert.match(content.unresolved.join(), /Stripe checkout — Not verified/);
  const frozen = content.claims.find((c: Claim) => c.id === "R50");
  assert.equal(frozen.status, "Unclear");

  // The same goes for a Scope Replay draft.
  const followup = "Add a photo gallery.";
  const extra = localExtract(followup).claims[0];
  const sent = await owner("POST", records, {
    kind: "scope",
    title: "Revision",
    version,
    followup: {
      source: followup,
      claims: [
        contact,
        { ...extra, id: "FR01" },
        { ...extra, id: "FR02", value: "Stripe checkout" },
      ],
    },
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  const draft = (await client("GET", records + "/2")).body.content;
  assert.match(JSON.stringify(draft.brief), /gallery/);
  assert.doesNotMatch(JSON.stringify(draft.brief), /Stripe/);

  // Two findings with one id could borrow each other's result.
  state.result.claims.at(-1)!.id = contact.id;
  const twice = await owner("PATCH", at, { version, state });
  assert.equal(twice.status, 400);
  assert.match(twice.body.error, /same id/);
});
