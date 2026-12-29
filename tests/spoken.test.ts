import assert from "node:assert/strict";
import { test } from "node:test";
import { semantic } from "../gemini";
import { anchored, span } from "../src/extract";
import { analyse, sections, tasks } from "../src/pipeline";
import { compare, preview, replayFindings } from "../src/replay";

// A real pair of voice notes, as transcribed.
const original =
  "Okay, so I want a modern, very stylish website.\nI want to sell my wooden dolls that I'm making in my shed.\nUm, I also want it to be very cool and very up-to-date.\nMy budget is 100 rupees.\nAnd I want it done ASAP.";
const followup =
  "Um, I want a vintage type site so I can sell my steel dolls.\nI want it to be very dull and boring.\nMy budget is 300 rupees. Done.";
const found = (s: string) =>
  analyse(s).claims.filter((c) => c.status !== "Missing");
const line = (s: string) =>
  found(s).map((c) => c.status + " " + c.category + ": " + c.value);
const replay = (a: string, b: string) => {
  const base = analyse(a).claims;
  return {
    base,
    changes: compare(base, replayFindings(a, b, analyse(b).claims)),
  };
};

test("spoken filler never becomes a finding", () => {
  for (const s of [original, followup])
    assert.doesNotMatch(line(s).join("\n"), /: (?:um|okay|so|done)\b/i);
  assert.deepEqual(line("Um. Uh, hmm. That's it. Done."), []);
  assert.match(line("Uh, add a contact form.").join(), /Confirmed Feature/);
});
test("a spoken request confirms the website and nothing subjective", () => {
  assert.deepEqual(
    tasks(analyse(original).claims).map((c) => c.value),
    ["I want a website"],
  );
  const design = found(original).filter((c) => c.category === "Design");
  assert.deepEqual(
    design.map((c) => c.value),
    ["modern", "stylish", "cool", "very up-to-date"],
  );
  assert.ok(design.every((c) => c.status === "Unclear"));
  assert.deepEqual(
    line(original).filter((s) => /Timeline|done/.test(s)),
    ["Unclear Timeline: ASAP"],
  );
  for (const c of [...found(original), ...found(followup)])
    assert.ok(c.evidence.length);
  for (const c of found(original))
    assert.ok(c.evidence.every((e) => anchored(original, e)));
});
test("dull and boring describe the look and never enter the checklist", () => {
  const { claims } = analyse(followup);
  assert.deepEqual(
    claims.filter((c) => c.category === "Design").map((c) => c.value),
    ["vintage", "dull", "boring"],
  );
  assert.deepEqual(
    tasks(claims).map((c) => c.value),
    ["I want a site"],
  );
  // A complaint about the current site is not a request for a boring one.
  const { changes } = replay(
    "Build a modern website.",
    "The current site is boring, make it vintage.",
  );
  const next = changes.find((c) => c.next.category === "Design")!.next.value;
  assert.match(next, /vintage/);
  assert.doesNotMatch(next, /boring/);
});
test("agreeing or wishing with cool is not a style", () => {
  for (const s of [
    "Cool, add a contact form.",
    "That's cool. Add a contact form.",
    "It would be cool to add a contact form.",
  ])
    assert.ok(!found(s).some((c) => c.category === "Design"), s);
});
test("selling something is context, and buying online stays a question", () => {
  const { claims, questions } = analyse(original);
  const sale = claims.find((c) => /wooden dolls/.test(c.value))!;
  assert.equal(sale.category, "Context");
  assert.match(
    questions.map((q) => q.question).join("\n"),
    /buy online or only browse/,
  );
  assert.doesNotMatch(
    sections(claims).find((s) => s.title === "Scope of work")!.body,
    /dolls/,
  );
  // Asking for online sales outright is still a request.
  assert.ok(
    found("Build a website. I want to sell my dolls online.").some(
      (c) => c.category !== "Context" && /online/.test(c.value),
    ),
  );
});
test("Gemini cannot turn selling into a store the client never asked for", async () => {
  const claim = (category: string, value: string, quote: string) => ({
    category,
    value,
    quote,
    status: "Confirmed",
    reason: "",
    question: "",
  });
  const run = (source: string, ...claims: ReturnType<typeof claim>[]) =>
    semantic(source, async (_, input) =>
      "claims" in (input as object) ? { reject: [], omitted: false } : claims,
    );
  const quote = "I want to sell my wooden dolls";
  const { claims, questions } = await run(
    "Build a website. " + quote + ".",
    claim("Deliverable", "Website", "Build a website"),
    claim("Feature", "E-commerce functionality for wooden dolls", quote),
  );
  assert.deepEqual(
    tasks(claims).map((c) => c.value),
    ["Website"],
  );
  assert.match(questions.map((q) => q.question).join(), /buy online/);
  const store = await run(
    "Let customers order my dolls from the site.",
    claim(
      "Feature",
      "Online store",
      "Let customers order my dolls from the site",
    ),
  );
  assert.equal(tasks(store.claims).length, 1);
});
test("an amount Gemini writes without its currency keeps the client's", async () => {
  const budget = async (value: string, quote: string) => {
    const { claims } = await semantic(quote + ".", async (_, input) =>
      "claims" in (input as object)
        ? { reject: [], omitted: false }
        : [
            {
              category: "Budget",
              value,
              quote,
              status: "Confirmed",
              reason: "",
              question: "",
            },
          ],
    );
    return claims.find((c) => c.category === "Budget")?.value;
  };
  const quote = "finance has now approved ₹1,20,000 instead";
  assert.equal(await budget("1,20,000", quote), "₹1,20,000");
  assert.equal(await budget("₹1,20,000", quote), "₹1,20,000");
  assert.equal(await budget("up to 2,000", "up to $2,000"), "up to $2,000");
  // A different amount is still refused.
  assert.notEqual(await budget("20,000", quote), "₹20,000");
});
test("Scope Replay compares the style, the product and the budget", () => {
  const { base, changes } = replay(original, followup);
  assert.equal(changes.length, 3);
  const [style, product, budget] = ["Design", "Context", "Budget"].map(
    (category) => changes.find((c) => c.next.category === category)!,
  );
  assert.deepEqual(
    [style, product, budget].map((c) => c.kind),
    ["Design change", "Changed", "Changed"],
  );
  assert.match(
    style.clarification!,
    /vintage, dull and boring look replace the modern, stylish and cool/,
  );
  assert.match(product.prior!.value, /wooden dolls/);
  assert.match(product.clarification!, /wooden dolls.*steel dolls/);
  assert.ok(!style.allow && !product.allow && budget.allow);
  for (const c of changes)
    assert.ok(c.next.evidence.every((e) => anchored(followup, e)));
  const plan = preview(
    base,
    changes,
    Object.fromEntries(
      changes.map((c) => [c.next.id, c.allow ? "propose" : "ask"]),
    ),
  );
  assert.match(plan.reply, /100 rupees → My budget is 300 rupees/);
  assert.doesNotMatch(plan.reply, /\bUm\b|Done|describe the design you want/);
  assert.deepEqual(plan.before, plan.after);
});
test("a product change is found in Gemini's wording too", () => {
  const claim = (id: string, value: string, quote: string, source: string) => ({
    id,
    category: "Context" as const,
    value,
    status: "Confirmed" as const,
    reason: "",
    question: "",
    evidence: [span(source, source.indexOf(quote), quote)],
  });
  const base = [
    claim(
      "R01",
      "Client sells wooden dolls",
      "I want to sell my wooden dolls that I'm making in my shed.",
      original,
    ),
  ];
  const changes = compare(
    base,
    replayFindings(original, followup, [
      claim("R01", "Client sells steel dolls", "sell my steel dolls", followup),
    ]),
  ).filter((c) => c.next.category === "Context");
  assert.equal(changes.length, 1);
  assert.equal(changes[0].kind, "Changed");
  assert.equal(changes[0].prior, base[0]);
  assert.match(changes[0].clarification!, /switching products/);
});
test("ordinary wording near the new rules keeps its meaning", () => {
  assert.deepEqual(line("Build a store so I can sell my candles online."), [
    "Confirmed Deliverable: Build a store so I can sell my candles online",
  ]);
  assert.deepEqual(line("Our current site looks dull."), [
    "Confirmed Context: Our current site looks dull",
    "Unclear Design: not dull",
  ]);
  assert.deepEqual(line("Send plain text emails to customers."), [
    "Confirmed Deliverable: Send plain text emails to customers",
  ]);
  const changes = replay(
    "Build a website. I want to sell my wooden dolls.",
    "We now sell plastic dolls.",
  ).changes;
  assert.deepEqual(
    changes.map((c) => c.kind + ": " + c.next.value),
    ["Changed: Selling plastic dolls"],
  );
  assert.deepEqual(
    replay(
      "Build a website. I want to sell my wooden dolls.",
      "I want to sell my dolls.",
    ).changes,
    [],
  );
});
test("the same product in other words is not a product change", () => {
  for (const s of [
    "I want to sell my dolls.",
    "So I can sell my handmade wooden dolls.",
  ])
    assert.ok(
      !replay(original, s).changes.some((c) => c.kind === "Changed"),
      s,
    );
});
