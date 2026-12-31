import assert from "node:assert/strict";
import { test } from "node:test";
import { analyse, tasks } from "../src/pipeline";

const work = (source: string) =>
  tasks(analyse(source).claims).map((c) => c.value);

test("a dependent phrase stays with the work it describes", () => {
  for (const source of [
    "Write a guide that explains tax law and payroll rules",
    "Create a report showing overdue invoices, describing the reason and the owner",
    "Build a page where members compare plans and prices",
  ])
    assert.deepEqual(work(source + "."), [source]);
});

test("separate items are still separate", () => {
  assert.deepEqual(
    work("Build a website with a gallery, a blog and a contact form."),
    ["Build a website", "a gallery", "a blog", "a contact form"],
  );
  assert.deepEqual(
    work("Create a page that lists our events and add a booking form."),
    ["Create a page that lists our events", "add a booking form"],
  );
  assert.ok(work("Add a booking system and online ordering.").length === 2);
});

test("names in a chat export are not the client", () => {
  for (const source of [
    "[10:02] PM: We need to build a referral page.",
    "[10:06] Sarah_Jenkins: Add a forum. Add a wiki.",
    "10:06 AM - Priya: Build a referral page.",
  ])
    assert.deepEqual(work(source), [], source);
  for (const name of ["Client", "Me"])
    assert.deepEqual(work(`[10:02] ${name}: Add a search box.`), [
      "Add a search box",
    ]);
  // The words are kept as an open question, without the name and time.
  assert.ok(
    analyse(
      "[12/03/26, 10:02 AM] Priya Shah: We need an online menu.",
    ).claims.some(
      (c) => c.status === "Unclear" && c.value === "We need an online menu",
    ),
  );
});

test("instructions about the answer are set aside only in a pasted prompt", () => {
  const rules =
    "Ensure the 'risks' array lists the delays. Generate a requirement for the login flow. Add a search box.";
  assert.deepEqual(work("Return a single valid JSON object. " + rules), [
    "Add a search box",
  ]);
  // The same kinds of words from a client are ordinary work.
  for (const source of [
    "Create a checklist for new staff.",
    "Write a technical specification for the app.",
    "Include a 'Book now' button.",
    "Make sure the 'Offers' page loads first.",
    "Generate an invoice for every order.",
  ])
    assert.equal(work(source).length, 1, source);
  // Asking for a product that uses JSON does not make the request a prompt.
  for (const first of [
    "Build an API that returns a JSON response with an id.",
    "The app must write logs as structured JSON.",
    "Export orders as valid JSON.",
    "The endpoint should return a single JSON object with all fields.",
  ])
    assert.deepEqual(
      work(
        first +
          " Create a checklist page. Provide email verification for new users.",
      ).slice(-2),
      ["Create a checklist page", "Provide email verification for new users"],
      first,
    );
});

test("a numbered requirement and a widened scope are requests", () => {
  assert.deepEqual(
    work(
      "Requirement 3: Integration with the CRM for lead tracking.\nThe team also requires the ability to export the matrix.\nThe project scope now includes a stock module.",
    ),
    [
      "Integration with the CRM for lead tracking",
      "The team also requires the ability to export the matrix",
      "The project scope now includes a stock module",
    ],
  );
  // The label does not make a doubt certain, or reach the next line.
  assert.deepEqual(
    work("Requirement 4: maybe an export.\nOur office is in Pune."),
    [],
  );
});
