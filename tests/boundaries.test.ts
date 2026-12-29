import assert from "node:assert/strict";
import { test } from "node:test";
import { validateFile } from "../media";
import { analyse, tasks, sections } from "../src/pipeline";
import { semantic } from "../gemini";
test("server rejects invalid content types, signatures and oversize files", () => {
  const png = Buffer.from("89504e470d0a1a0a00000000", "hex");
  assert.ok(validateFile("image/png", png));
  assert.ok(!validateFile("image/jpeg", png));
  assert.ok(!validateFile("text/html", png));
  assert.ok(!validateFile("application/pdf", Buffer.from("not a valid PDF")));
  assert.ok(
    !validateFile(
      "image/png",
      Buffer.concat([png, Buffer.alloc(8 * 1024 * 1024)]),
    ),
  );
});
test("later denial blocks the previous amount", () => {
  const { claims } = analyse(
    "Our budget is £20k. Finance hasn’t approved that.",
  );
  assert.ok(
    claims.some((c) => c.category === "Budget" && c.status === "Unclear"),
  );
  assert.doesNotMatch(JSON.stringify(sections(claims)), /20k/);
});
test("technology and device constraints do not enter the checklist", () => {
  const { claims } = analyse(
    "Build my website in React. It must work on mobile.",
  );
  assert.equal(
    claims.filter(
      (c) => c.category === "Constraint" && c.status === "Confirmed",
    ).length,
    2,
  );
  assert.equal(tasks(claims).length, 1);
});
test("mixed excluded and requested actions", () => {
  const { claims } = analyse("Please add checkout and do not add live chat.");
  assert.match(tasks(claims)[0].value, /checkout/);
  assert.equal(tasks(claims).length, 1);
});
test("approval conditions cannot slip through an exact match", async () => {
  let n = 0;
  const s = "Maybe use Stripe";
  const r = await semantic(s, async () =>
    ++n === 3
      ? { reject: [], omitted: false }
      : [
          {
            category: "Feature",
            value: "Use Stripe",
            quote: s,
            status: "Confirmed",
            question: "",
            reason: "",
          },
        ],
  );
  assert.equal(tasks(r.claims).length, 0);
});
test("timeline and cap stay separate", () => {
  const r = analyse("Build a website for $2000 by 12 May 2027.");
  assert.match(r.claims.find((c) => c.category === "Timeline")!.value, /2027/);
  assert.equal(
    r.claims.find((c) => c.category === "Budget")!.value,
    "for $2000",
  );
});
