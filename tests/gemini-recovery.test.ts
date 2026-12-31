import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { tasks } from "../src/pipeline";

const make = (
  category: string,
  value: string,
  quote: string,
  status = "Confirmed",
) => ({ category, value, quote, status, reason: "", question: "" });
const run = async (source: string, found: object[]) => {
  const result = await semantic(source, async (_, input) =>
    Object.hasOwn(input as object, "claims")
      ? { reject: [], omitted: false }
      : found,
  );
  return { result, work: tasks(result.claims).map((c) => c.value) };
};

test("a vague word Gemini skipped still becomes a question", async () => {
  const { result } = await run("Add an export that finishes quickly.", [
    make("Feature", "Export", "Add an export"),
  ]);
  assert.ok(
    result.claims.some((c) => c.status === "Unclear" && c.value === "quickly"),
  );
});

test("one unlinked correction does not discard the analysis", async () => {
  const responses = [
    [
      make("Deliverable", "Website", "Build a website"),
      make("Feature", "Chat", "add Chat"),
    ],
    [{ ...make("Feature", "Chat", "Add chat"), repairFor: -1 }],
    { reject: [], omitted: false },
  ];
  const result = await semantic("Build a website. Add chat.", async () =>
    responses.shift(),
  );
  assert.deepEqual(
    tasks(result.claims).map((c) => c.value),
    ["Website"],
  );
  assert.ok(
    result.extractionDiagnostics!.some(
      (d) => d.issue.code === "unlinked-repair" && d.withheld,
    ),
  );
});

test("a name in the same statement supports a finding with a shorter quote", async () => {
  const salesforce = "We need to update leads in our Salesforce account";
  const lead = [make("Feature", "Update leads in Salesforce", "update leads")];
  assert.deepEqual((await run(salesforce + ".", lead)).work, [
    "Update leads in Salesforce",
  ]);
  for (const other of [
    "We need to update leads in HubSpot, not Salesforce.",
    "We need to update leads in HubSpot instead of Salesforce.",
    "We need to update leads, maybe in Salesforce.",
    "We need to update leads. Our old tool was Salesforce.",
  ])
    assert.ok(
      !(await run(other, lead)).work.some((v) => /Salesforce/.test(v)),
      other,
    );
});
