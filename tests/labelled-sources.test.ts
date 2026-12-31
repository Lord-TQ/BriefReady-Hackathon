import assert from "node:assert/strict";
import { test } from "node:test";
import { anchored, direction } from "../src/extract";
import { analyse, tasks } from "../src/pipeline";

const read = (source: string) => {
  const { claims } = analyse(source);
  for (const claim of claims)
    for (const evidence of claim.evidence)
      assert.ok(anchored(source, evidence), claim.value);
  return claims
    .filter((c) => c.status !== "Missing")
    .map((c) => [c.status, c.category, c.value]);
};
const has = (source: string, ...finding: string[]) =>
  assert.ok(
    read(source).some((f) => finding.every((part, i) => f[i] === part)),
    source + "\n" + JSON.stringify(read(source)),
  );

test("a label names the source and stays out of the finding", () => {
  const add = ["Confirmed", "Feature", "Add a booking form"];
  has("Client Email: 'Add a booking form.'", ...add);
  has("[Client Request]: “Add a booking form.”", ...add);
  has("Input 2: Client Note (English) - 'Add a booking form'", ...add);
  has("🚀 Client: 'Add a booking form.'", ...add);
  has("FR-01: Add a booking form", ...add);
  // The inner quotation does not end the outer one.
  has(
    "Client: 'Add a 'Clan' page for teams.'",
    "Confirmed",
    "Feature",
    "Add a 'Clan' page for teams",
  );
  has("Add a button: 'Save draft'", "Confirmed", "Feature");
});

test("words quoted from anyone but the client are never agreed", () => {
  for (const label of [
    "Dev Lead",
    "[Vendor Note]",
    "PM",
    "Priya",
    "User A",
    "[10:02 AM] Mike (Backend Lead)",
    "Speaker (Sarah Chen, CTO)",
    "Architect's Email",
  ])
    assert.deepEqual(
      tasks(analyse(label + ": 'Add a loyalty program.'").claims),
      [],
      label,
    );
  assert.deepEqual(
    tasks(analyse("Dev: Add a blog.\nClient: Add a search box.").claims).map(
      (c) => c.value,
    ),
    ["Add a search box"],
  );
  // The attribution ends with the quotation.
  has(
    "Dev Lead: 'We should add a blog.' Add a search box.",
    "Confirmed",
    "Feature",
    "Add a search box",
  );
});

test("must and should state requirements without splitting them", () => {
  has(
    "The dashboard must show daily sales and stock levels.",
    "Confirmed",
    "Feature",
    "The dashboard must show daily sales and stock levels",
  );
  has("System uptime must be 99.9%.", "Confirmed", "Constraint");
  has("Ensure prices are updated every hour.", "Confirmed", "Feature");
  has("The app will support English and Hindi.", "Confirmed", "Feature");
  for (const source of [
    "Maybe the site should support Arabic.",
    "The app must work offline if possible.",
    "My partner should call you.",
    "The event will be in June.",
    "The site must be delivered by 12 March 2027.",
  ])
    assert.deepEqual(tasks(analyse(source).claims), [], source);
});

test("removing vague words never leaves a broken confirmed finding", () => {
  for (const source of [
    "The app should be fast, secure and easy to use.",
    "The UI must be simple and show totals.",
    "Our current site is slow and the checkout is stuck at payment.",
  ])
    for (const [status, , value] of read(source))
      assert.ok(
        status === "Unclear" || source.includes(value),
        source + " → " + value,
      );
});

test("must not, out of scope and cannot use rule work out", () => {
  for (const source of [
    "The app must not store card numbers.",
    "Users should not see other people's invoices.",
    "Out of scope: mobile app, payments and hosting.",
    "Recurring billing is out of scope.",
    "We can't use Stripe.",
  ]) {
    has(source, "Confirmed", "Exclusion");
    assert.deepEqual(tasks(analyse(source).claims), [], source);
  }
  assert.ok(read("I can't log in.").every(([, c]) => c !== "Exclusion"));
  has("My website shouldn't look boring.", "Unclear", "Design", "not boring");
});

test("directions for preparing a brief are not project work", () => {
  for (const source of [
    "Generate a verified project brief from these notes.",
    "Return one JSON object with the keys scope, budget and risks.",
    "Act as a senior business analyst.",
  ]) {
    const { claims } = analyse(source);
    assert.deepEqual(tasks(claims), [], source);
    // They stay visible, so nothing is dropped without a trace.
    assert.ok(
      claims.some((c) => c.reason === direction),
      source,
    );
  }
  has("Write a creative brief for our spring campaign.", "Confirmed");
  has(
    "Create an API endpoint that returns a JSON object with fields id, name and price.",
    "Confirmed",
    "Deliverable",
  );
});

test("brackets and field lists stay in one piece", () => {
  has(
    "Add filters (size, colour, brand) and a wishlist.",
    "Confirmed",
    "Feature",
    "Add filters (size, colour, brand)",
  );
  has(
    "Export must include user_id, order_id, created_at and total.",
    "Confirmed",
    "Feature",
    "Export must include user_id, order_id, created_at and total",
  );
});

test("real-time and instant need a number, and the request stays", () => {
  has(
    "I need real-time order tracking.",
    "Unclear",
    "Performance",
    "real-time",
  );
  has("I need real-time order tracking.", "Confirmed", "Feature");
});

test("a heading decides what the list under it means", () => {
  const source =
    "Build a website for my bakery.\nOut of scope:\n- Build a mobile app\n- Payments\n\nNice to have:\n- Add live chat\n- Dark mode\n\nFeatures:\n1. Contact form\n2. Opening hours\n\nAdd a blog.";
  assert.deepEqual(
    tasks(analyse(source).claims).map((c) => c.value),
    [
      "Build a website for my bakery",
      "Contact form",
      "Opening hours",
      "Add a blog",
    ],
  );
  has(source, "Confirmed", "Exclusion", "Build a mobile app");
  has(source, "Confirmed", "Exclusion", "Payments");
  has(source, "Unclear", "Feature", "Add live chat");
  has("Exclusions: hosting and training.", "Confirmed", "Exclusion");
  assert.deepEqual(tasks(analyse("Optional: add a blog.").claims), []);
  // One heading does not reach past the next label.
  assert.deepEqual(
    tasks(analyse("Requirement: add a map. Goal: more bookings.").claims).map(
      (c) => c.value,
    ),
    ["add a map"],
  );
  // A list does not turn a developer's idea into agreed work.
  assert.deepEqual(
    tasks(analyse("Features:\n- Dev: 'Add a forum.'").claims),
    [],
  );
});

test("user stories keep the want and drop the role", () => {
  has(
    "As a shopper, I want to save items so that I can order them again.",
    "Confirmed",
  );
});

test("how long to keep something is not a delivery date", () => {
  assert.ok(
    read("Retain request logs for 90 days.").every(([, c]) => c !== "Timeline"),
  );
  has(
    "Retain request logs for 90 days.",
    "Confirmed",
    "Feature",
    "Retain request logs for 90 days",
  );
  has("Deliver it in 3 weeks.", "Unclear", "Timeline");
});
