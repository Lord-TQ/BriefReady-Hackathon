import { test } from "node:test";
import assert from "node:assert/strict";
import { applyAnswers, asks } from "../src/answers";
import { span } from "../src/extract";
import { gaps } from "../src/ontology";
import { analyse, sections, tasks } from "../src/pipeline";
import type { Category, Claim } from "../src/types";

const decisions = (source: string) =>
  analyse(source).claims.flatMap((c) => c.decision ?? []);
const kinds = (source: string) =>
  [...new Set(decisions(source).map((id) => id.split(".")[0]))].sort();

test("each kind of job raises its own decisions", () => {
  for (const [source, expected] of [
    [
      "Build a mobile app for my gym so members can book classes.",
      "app booking",
    ],
    ["Build an API that connects our CRM to our billing system.", "api"],
    [
      "Write five blog articles about home gardening for my nursery.",
      "content",
    ],
    ["Design a logo for my coffee shop.", "design"],
    ["Build a sales dashboard for our team.", "dashboard"],
    ["Add online booking to my salon website.", "booking"],
    ["Add an AI chatbot to our support page.", "chatbot"],
    ["Move our WordPress site to Shopify.", "move"],
    ["Improve the SEO of my website.", "seo"],
    ["Automate our invoice emails from a spreadsheet.", "automation"],
    ["My website is very slow. Please speed it up.", "speed"],
    ["The login button is broken.", "fix"],
    ["Build an online store for candles.", "site store"],
  ])
    assert.equal(kinds(source).join(" "), expected, source);
});

test("a decision the client already covered is not raised", () => {
  for (const [source, id] of [
    ["Build an Android and iOS app for my gym.", "app.platforms"],
    ["Design a logo for packaging. Deliver SVG.", "design.use"],
    ["Design a logo for packaging. Deliver SVG.", "design.formats"],
    ["Write two articles of 800 words each.", "content.length"],
    ["Build a sales dashboard from our Google Sheets.", "dashboard.source"],
    ["Build an online store with Stripe.", "store.provider"],
  ])
    assert.ok(!decisions(source).includes(id), source + " " + id);
  assert.deepEqual(
    decisions(
      "Write 10 product descriptions, 200 words each, in a friendly tone. I will send notes.",
    ),
    [],
  );
});

test("excluded, tentative, existing and repaired work raises no new-build decisions", () => {
  for (const [source, kind] of [
    ["Build a website. No mobile app.", "app"],
    ["Maybe build a mobile app later.", "app"],
    ["We already have a mobile app. Fix the login crash on Android.", "app"],
    ["Add login to our existing mobile app.", "app"],
    ["Our competitor has a chatbot. Build a landing page.", "chatbot"],
    ["Fix the slow checkout.", "store"],
    ["Build a website. I will provide the logo.", "design"],
    ["Move the blog to phase 2.", "move"],
    ["Write a newsletter sign-up form.", "content"],
  ])
    assert.ok(!kinds(source).includes(kind), source);
});

test("an app store is not a website", () => {
  const r = analyse(
    "Build an iOS app with email login. Publish it on the App Store.",
  );
  assert.ok(r.labels.includes("Mobile app"), r.labels.join());
  assert.ok(!r.claims.some((c) => c.decision?.startsWith("site.")));
  assert.ok(kinds("Build an online store for candles.").includes("site"));
});

test("missing decisions explain themselves and never invent evidence or scope", () => {
  const r = analyse(
    "Create a mobile app and a logo and a chatbot and an API and a sales dashboard with booking.",
  );
  const raised = r.claims.filter((c) => c.decision);
  assert.ok(raised.length > 10);
  assert.equal(new Set(raised.map((c) => c.decision)).size, raised.length);
  for (const c of raised) {
    assert.equal(c.status, "Missing");
    assert.deepEqual(c.evidence, []);
    assert.ok(c.reason && c.question?.endsWith("?") && c.affects?.length);
  }
  assert.ok(r.questions.length <= 5);
  const body = JSON.stringify(sections(r.claims));
  for (const c of raised) assert.ok(!body.includes(c.value + ":"), c.value);
  assert.ok(tasks(r.claims).every((c) => c.status === "Confirmed"));
});

test("Gemini findings raise the same decisions as local ones", () => {
  const find = (
    source: string,
    category: Category,
    value: string,
    quote: string,
  ) =>
    analyse(
      source,
      {
        claims: [
          {
            id: "",
            category,
            value,
            status: "Confirmed",
            reason: "",
            evidence: [span(source, source.indexOf(quote), quote)],
          } satisfies Claim,
        ],
        warnings: [],
      },
      "Gemini + evidence checks",
    ).claims.flatMap((c) => c.decision ?? []);
  const hinglish = "Mujhe apni gym ke liye mobile app chahiye.";
  assert.ok(
    find(
      hinglish,
      "Deliverable",
      "Mobile app for the gym",
      "mobile app",
    ).includes("app.platforms"),
  );
  const move = "We want to go from WordPress to Shopify.";
  assert.ok(
    find(move, "Deliverable", "WordPress to Shopify migration", move).includes(
      "move.links",
    ),
  );
});

test("an answer settles its decision and raises the ones it creates", () => {
  const first = analyse("Build a website for my clothing brand.");
  const respond = (from: typeof first, decision: string, text: string) => {
    const target = from.questions.find((c) => c.decision === decision);
    assert.ok(target, decision);
    return applyAnswers(from, from.claims, asks(from.questions), {
      [target.id]: text,
    });
  };
  const open = (r: typeof first) =>
    r.claims.filter((c) => c.status === "Missing").map((c) => c.decision);
  assert.ok(!open(first).includes("store.provider"));

  const buying = respond(first, "site.sales", "Buy online");
  assert.ok(open(buying).includes("store.provider"));
  assert.ok(!open(buying).includes("site.sales"));
  assert.equal(
    new Set(buying.claims.map((c) => c.id)).size,
    buying.claims.length,
  );
  assert.ok(
    !open(respond(first, "site.sales", "Browse only")).includes(
      "store.provider",
    ),
  );

  // A later round neither repeats the follow-up nor asks a settled one again.
  const settled = respond(buying, "store.provider", "Razorpay");
  assert.ok(!open(settled).includes("store.provider"));
  assert.ok(!open(settled).includes("site.sales"));
  const unsure = respond(buying, "store.provider", "Not sure yet");
  assert.equal(
    unsure.claims.filter((c) => c.decision === "store.provider").length,
    1,
  );
});

test("a huge repetitive finding cannot stall the rules", () => {
  const value = "move site ".repeat(2000);
  const began = performance.now();
  gaps({
    text: value,
    claims: [
      {
        id: "R01",
        category: "Feature",
        value,
        status: "Confirmed",
        reason: "",
        evidence: [span(value, 0, value)],
      },
    ],
  });
  assert.ok(performance.now() - began < 2000);
});
