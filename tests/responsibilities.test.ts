import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { anchored } from "../src/extract";
import { sections, tasks } from "../src/pipeline";
import type { Candidate } from "../src/types";

const claim = (value: string, quote = value): Candidate => ({
  category: "Responsibility",
  value,
  quote,
  status: "Confirmed",
  question: "",
  reason: "",
});
async function run(
  source: string,
  extracted: Candidate[] = [],
  reject: number[] = [],
) {
  let calls = 0,
    reviewed: Candidate[] = [];
  const result = await semantic(source, async (_, input) => {
    calls++;
    if (!Object.hasOwn(input as object, "claims")) return extracted;
    reviewed = (input as { claims: Candidate[] }).claims;
    return { reject, omitted: false };
  });
  assert.equal(calls, 2);
  for (const c of result.claims)
    for (const e of c.evidence) assert.ok(anchored(source, e));
  const owners = result.claims.filter(
    (c) => c.category === "Responsibility" && c.status !== "Missing",
  );
  const brief = sections(result.claims).find(
    (s) => s.title === "Responsibilities",
  )!.body;
  return { result, owners, reviewed, brief };
}
test("omitted assignments go through independent review without becoming tasks", async () => {
  const { result, owners, reviewed, brief } = await run(
    "Build a website. I will supply the artwork.",
  );
  assert.equal(owners.length, 1);
  assert.equal(reviewed[0].value, "I will supply the artwork");
  assert.match(brief, /supply the artwork/);
  assert.equal(tasks(result.claims).length, 0);
  assert.equal(result.verification?.byClaim[owners[0].id].status, "passed");
});
test("a broad quote cannot hide a second independent responsibility", async () => {
  const quote = "I will provide photos. I will provide the logo.";
  const { owners, reviewed } = await run("Build a website. " + quote, [
    claim("I will provide photos", quote),
  ]);
  assert.deepEqual(
    owners.map((c) => c.value),
    ["I will provide photos", "I will provide the logo"],
  );
  assert.equal(reviewed.length, 2);
  assert.equal(reviewed[1].quote, "I will provide the logo");
});
test("partial same-owner lists retain every object once", async () => {
  const source = "I will provide photos and website content.";
  const { owners, brief } = await run(source, [
    claim("I will provide photos", source),
  ]);
  assert.equal(owners.length, 1);
  assert.match(brief, /photos and website content/);
});
test("independent owners remain paired with their own actions", async () => {
  for (const [left, join, right] of [
    [
      "The client will provide photos",
      " and ",
      "the developer will prepare the content",
    ],
    [
      "I will handle hosting",
      ", but ",
      "the developer must configure the domain",
    ],
  ]) {
    const source = left + join + right + ".";
    const { owners, reviewed } = await run(source, [claim(left, source)]);
    assert.deepEqual(
      owners.map((c) => c.value),
      [left, right],
    );
    assert.deepEqual(
      reviewed.map((c) => c.quote),
      [left, right],
    );
    assert.ok(owners.every((c) => c.status === "Confirmed"));
  }
});
test("tentative, ambiguous and conditional owners stay open", async () => {
  for (const text of [
    "If approved, I will provide photos.",
    "I might supply the files.",
    "I will provide photos if approved.",
    "We can send the copy.",
    "They will supply content.",
  ]) {
    const { owners, brief } = await run(text);
    assert.equal(owners.length, 1, text);
    assert.equal(owners[0].status, "Unclear");
    assert.ok(owners[0].question);
    assert.equal(brief, "To be confirmed.");
  }
});
test("negative assignments cannot become positive obligations", async () => {
  const { owners, brief } = await run("I will not provide the logo.");
  assert.equal(owners[0].status, "Unclear");
  assert.match(owners[0].value, /not/);
  assert.doesNotMatch(brief, /logo/);
});
test("repeated provider output and repeated source assignments do not duplicate", async () => {
  const text = "We will manage hosting";
  assert.equal((await run(text, [claim(text), claim(text)])).owners.length, 1);
  assert.equal((await run(text + ". " + text + ".")).owners.length, 1);
});
test("wrong owner or invented extra work cannot replace source assignments", async () => {
  const text = "The client will provide the logo";
  const { brief, reviewed } = await run(text, [
    claim("The developer will provide the logo and hosting", text),
  ]);
  assert.equal(brief, text);
  assert.equal(reviewed.length, 1);
  assert.equal(reviewed[0].value, text);
});
test("review rejection requires human review and never enters the brief", async () => {
  const { result, brief } = await run("I will supply a recording.", [], [0]);
  const item = result.claims.find((c) => c.value.includes("recording"))!;
  assert.equal(item.withheld, "human_review");
  assert.equal(item.status, "Unclear");
  assert.ok(item.question);
  assert.doesNotMatch(brief, /recording/);
});
test("conflicting owners and corrections cannot silently confirm stale commitments", async () => {
  for (const source of [
    "I will provide photos. The developer will provide the photos.",
    "I will provide photos. Actually, the developer will provide photos instead.",
  ]) {
    const { owners } = await run(source);
    assert.equal(owners.length, 2);
    assert.ok(owners.every((c) => c.status === "Unclear"));
  }
});
test("mixed-script assignments preserve native text and Unicode offsets", async () => {
  const { owners, brief } = await run("मैं फोटो दूंगा। I will provide the logo.");
  assert.ok(
    owners.some((c) => c.value.includes("फोटो") && c.status === "Unclear"),
  );
  assert.match(brief, /logo/);
});
test("a provider translation is preserved alongside a recovered assignment", async () => {
  const { owners } = await run("मैं फोटो दूंगा। I will provide the logo.", [
    claim("I will supply photos", "मैं फोटो दूंगा"),
  ]);
  assert.equal(owners.length, 2);
  assert.ok(owners.some((c) => c.value.includes("photos")));
});
test("a narrow quotation must not duplicate an object from a longer assignment", async () => {
  const { brief, owners } = await run(
    "I will provide photos and website content.",
    [claim("I will provide photos")],
  );
  assert.equal(owners.length, 1);
  assert.equal(brief, "I will provide photos and website content");
});
test("recovery cannot grant development readiness", async () => {
  const { result } = await run("Build a website. I will supply the logo.", [
    { ...claim("Build a website"), category: "Deliverable" },
  ]);
  assert.equal(tasks(result.claims).length, 1);
  assert.ok(result.readiness?.length);
  assert.ok(
    result.readiness.every(
      (r) => !r.approvedRevision && !/ready for development/i.test(r.state),
    ),
  );
});
