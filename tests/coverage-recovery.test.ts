import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { tasks } from "../src/pipeline";
import { anchored } from "../src/extract";

test("omitted tasks and constraints become specific blocked review items", async () => {
  const source =
    "Build a website. Add a contact form. No checkout. Budget ₹25,000. Launch by 18 June 2027.";
  let calls = 0;
  const result = await semantic(source, async (_, input) => {
    calls++;
    return Object.hasOwn(input as object, "claims")
      ? { reject: [], omitted: true }
      : [
          {
            category: "Deliverable",
            value: "Website",
            quote: "Build a website",
            status: "Confirmed",
            reason: "",
            question: "",
          },
        ];
  });
  assert.equal(calls, 2);
  for (const words of [/contact form/i, /checkout/i, /25,000/, /18 June/]) {
    const item = result.claims.find((c) => words.test(c.value));
    assert.ok(item, String(words));
    assert.equal(item.status, "Unclear");
    assert.equal(item.withheld, "human_review");
    assert.ok(item.evidence.every((e) => anchored(source, e)));
  }
  assert.ok(
    result.extractionDiagnostics!.some(
      (d) => d.issue.code === "review-omission" && d.sourceLocations.length,
    ),
  );
  assert.ok(!tasks(result.claims).some((c) => /contact form/i.test(c.value)));
});

test("a rejected hallucination stays inspectable without becoming actionable", async () => {
  const source = "Build a catalogue.";
  const result = await semantic(source, async (_, input) =>
    Object.hasOwn(input as object, "claims")
      ? { reject: [0], omitted: true }
      : [
          {
            category: "Feature",
            value: "Automatic refunds",
            quote: "Build a catalogue",
            status: "Confirmed",
            reason: "",
            question: "",
          },
        ],
  );
  assert.equal(tasks(result.claims).length, 0);
  assert.ok(result.claims.some((c) => c.status === "Unclear" && c.withheld));
  assert.ok(
    result.extractionDiagnostics!.some(
      (d) =>
        d.issue.code === "review-rejection" &&
        d.candidate?.value === "Automatic refunds",
    ),
  );
});
