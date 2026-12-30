import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { anchored } from "../src/extract";
import { tasks } from "../src/pipeline";
import type { Candidate } from "../src/types";
import { ExtractionOutputError } from "../src/understand/diagnostics";

const make = (
  category: Candidate["category"],
  value: string,
  quote: string,
): Candidate => ({
  category,
  value,
  quote,
  status: "Confirmed",
  reason: "",
  question: "",
});
const review = { reject: [], omitted: false };

test("reports original quotes, exact Unicode locations and distinct failures", async () => {
  const source =
    "🚀 Add chat. Add chat. Budget ₹200. चेकआउट नको. अगर मंज़ूर हुआ तो लॉगिन जोड़ना है।";
  const proposed = [
    make("Feature", "Chat", "Add chat"),
    make("Feature", "Export", "Export data"),
    make("Budget", "₹300", "Budget ₹200"),
    make("Budget", "$200", "Budget ₹200"),
    make("Feature", "Checkout", "चेकआउट नको"),
    make("Feature", "Login", "अगर मंज़ूर हुआ तो लॉगिन जोड़ना है"),
  ];
  const responses = [proposed, [], review];
  const result = await semantic(source, async () => responses.shift());
  const diagnostics = result.extractionDiagnostics!;
  assert.deepEqual(
    diagnostics.map(({ issue }) => issue.code),
    [
      "ambiguous-quotation",
      "missing-quotation",
      "incorrect-number",
      "incorrect-currency",
      "lost-negation",
      "lost-condition-or-uncertainty",
    ],
  );
  assert.equal(diagnostics[0].candidate?.quote, "Add chat");
  assert.deepEqual(
    diagnostics[0].sourceLocations.map((location) => location.start),
    [2, 12],
  );
  assert.deepEqual(diagnostics[1].sourceLocations, []);
  for (const diagnostic of diagnostics) {
    assert.equal(diagnostic.correction, "failed");
    assert.ok(diagnostic.withheld && diagnostic.needsHumanInterpretation);
    assert.ok(
      diagnostic.sourceLocations.every((location) =>
        anchored(source, location),
      ),
    );
  }
  assert.equal(tasks(result.claims).length, 0);
});

test("links each correction to its original index and still applies semantic vetoes", async () => {
  const source = "Add chat and search.";
  const proposed = [
    make("Feature", "Chat", "Add Chat"),
    make("Feature", "Search", "add Search"),
  ];
  const repaired = [
    { ...make("Feature", "Search", "search"), repairFor: 1 },
    { ...make("Feature", "Chat", "Add chat"), repairFor: 0 },
  ];
  const responses = [proposed, repaired, { reject: [0], omitted: true }];
  const result = await semantic(source, async () => responses.shift());
  assert.deepEqual(
    tasks(result.claims).map(({ value }) => value),
    ["Chat"],
  );
  const diagnostics = result.extractionDiagnostics!;
  assert.deepEqual(
    diagnostics.slice(0, 2).map(({ correction }) => correction),
    ["succeeded", "succeeded"],
  );
  assert.equal(diagnostics[2].candidate?.value, "Search");
  assert.equal(diagnostics[2].issue.code, "review-rejection");
  assert.equal(diagnostics[2].withheld, true);
  assert.equal(diagnostics[3].issue.code, "review-omission");
});

test("withholds ambiguous repair links and fails closed on invalid review structure", async () => {
  const proposed = [make("Feature", "Chat", "add Chat")];
  const corrected = { ...make("Feature", "Chat", "Add chat"), repairFor: 0 };
  const responses = [proposed, [corrected, corrected], review];
  const result = await semantic("Add chat.", async () => responses.shift());
  assert.equal(tasks(result.claims).length, 0);
  assert.equal(result.extractionDiagnostics![0].correction, "failed");
  assert.ok(
    result
      .extractionDiagnostics!.slice(1)
      .every((d) => d.issue.code === "unlinked-repair"),
  );

  const malformed = [[corrected], { reject: [9], omitted: false }];
  await assert.rejects(
    semantic("Add chat.", async () => malformed.shift()),
    (error: unknown) =>
      error instanceof ExtractionOutputError &&
      error.diagnostics[0].stage === "review" &&
      error.diagnostics[0].issue.code === "invalid-structured-output",
  );
});

test("one independent review retry must still return valid rejection indices", async () => {
  const responses = [
    [make("Feature", "Add chat", "Add chat")],
    { reject: [1], omitted: false },
    { reject: [0], omitted: false },
  ];
  let calls = 0;
  const result = await semantic("Add chat.", async () => {
    calls++;
    return responses.shift();
  });
  assert.equal(calls, 3);
  assert.equal(tasks(result.claims).length, 0);
  assert.ok(result.claims.some((c) => c.status === "Unclear" && c.withheld));
});
