import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compare,
  preview,
  replayFindings,
  shift,
  type Change,
  type Choice,
} from "../src/replay";
import { analyse } from "../src/pipeline";
import { anchored } from "../src/extract";
import type { Category, Claim, Status } from "../src/types";

// Each case pairs an original request with a follow-up. Expectations describe
// the decision a freelancer should see, not the exact sentence.
const fitness =
  "Build a fitness app for Android. Add workout tracking. No online payments in the first release. Budget ₹1,20,000. Launch by 28 February 2027.";
const bakery =
  "Build a website for my bakery with an online ordering form and a photo gallery. Include a blog. Budget $3,000. Launch by 10 March 2027. You will write the copy.";
const dashboard =
  "I already have a React website. Add Google login and fix the slow loading dashboard. No checkout. Budget capped at $2,000.";
const brand =
  "Build a modern website for my clothing brand with a contact form. I will supply the photos. My budget is ₹25,000. Need it ASAP.";
const logo =
  "Design one square logo. Deliver SVG and PNG by 18 June 2027. Budget ₹8,000. I supply the sketch.";
const api =
  "Fix the login error in our API. Add rate limiting. Do not change the database. Budget $1,200. Finish by 20 April 2027.";
const posters =
  "Design two event posters in a vintage style. Provide print-ready PDF files. Budget ₹15,000. Need them by 12 March 2027.";
const shop =
  "Build an online store for handmade candles. Add product search and wishlists. Integrate PayPal. No blog. Budget between $5,000 and $6,000. Launch by 30 June 2027.";

function replay(original: string, message: string) {
  const base = analyse(original).claims;
  const changes = compare(
    base,
    replayFindings(original, message, analyse(message).claims),
  );
  for (const c of changes) {
    assert.ok(c.next.evidence.length);
    for (const e of c.next.evidence) assert.ok(anchored(message, e), e.quote);
  }
  const plan = preview(
    base,
    changes,
    Object.fromEntries(
      changes
        .filter((c) => c.kind !== "Repeated")
        .map((c): [string, Choice] => [c.next.id, c.allow ? "propose" : "ask"]),
    ),
  );
  return {
    base,
    changes,
    plan,
    kinds: changes.map((c) => c.kind),
    tasks: plan.after.map((c) => c.value),
    kept: plan.before.every((c) => plan.after.includes(c)),
  };
}
const open = (c: Change) => !c.allow && c.kind !== "Repeated";

test("restating agreed points in other words is not a change", () => {
  for (const [original, message] of [
    [fitness, fitness],
    [
      fitness,
      "Just a reminder, please add workout tracking. The budget is ₹1,20,000. We launch by 28 February 2027.",
    ],
    [fitness, "Budget is ₹120,000. Launch on 2027-02-28."],
    [fitness, "Launch by February 28, 2027. Launch by 28th Feb 2027."],
    [fitness, "Again, no online payments in the first release please."],
    [dashboard, "Our budget is still $2k. Please add Google sign in."],
    [
      dashboard,
      "- Add Google login\n- Fix the slow dashboard\n- No checkout\n- Budget $2,000",
    ],
    [
      bakery,
      "We need the blog. Also include the photo gallery and the ordering form.",
    ],
    [bakery, "Everything stays the same. Keep the budget as it is."],
    [
      brand,
      "Remember I want it modern. Still need it ASAP. I'll send the photos.",
    ],
    [posters, "Two posters, vintage style, PDF. ₹15,000. 12 March 2027."],
    [api, "Did you fix the login error yet? Rate limiting is important."],
  ]) {
    const r = replay(original, message);
    assert.ok(r.changes.length, message);
    assert.deepEqual([...new Set(r.kinds)], ["Repeated"], message);
    assert.ok(r.kept);
    assert.equal(r.plan.questions.length, 0);
    assert.match(r.plan.reply, /nothing changes/);
  }
});
test("a request repeated inside one message needs one decision", () => {
  const r = replay(
    bakery,
    "Add a newsletter signup. Please add a newsletter signup. And don't forget to add the newsletter signup form!",
  );
  assert.deepEqual(r.kinds, ["New request"]);
  assert.equal(r.changes[0].next.evidence.length, 3);
});
test("greetings, sign-offs and list markers are not findings", () => {
  const r = replay(
    fitness,
    "Hello team,\n\nThanks for the quick reply!\n\n1. Add a leaderboard 🏆\n2) Budget ₹1,20,000 ✅\n\nLet me know what you think.\n\nBest regards,\nPriya",
  );
  assert.deepEqual(r.kinds, ["New request", "Repeated"]);
  assert.equal(r.changes[0].next.value, "Add a leaderboard");
});

test("a shared word does not make a new request replace agreed work", () => {
  for (const [original, message] of [
    [dashboard, "Add Google analytics."],
    [dashboard, "Add a new dashboard for admins."],
    [dashboard, "No Outlook login."],
    [fitness, "Add workout sharing."],
    [bakery, "Add a contact form. Add blog search. No blog comments."],
    [brand, "Add another contact form."],
  ]) {
    const r = replay(original, message);
    assert.ok(
      r.kinds.every((k) => k === "New request" || k === "New exclusion"),
      message + r.kinds,
    );
    assert.ok(r.kept, message);
  }
});
test("removing agreed work takes it out instead of adding a task", () => {
  for (const message of [
    "Remove the blog. Drop the photo gallery.",
    "We don't need the blog anymore. Skip the photo gallery.",
    "Drop the blog and the photo gallery.",
    "Blog not needed. No photo gallery.",
  ]) {
    const r = replay(bakery, message);
    assert.deepEqual(r.kinds, ["Reversal", "Reversal"], message);
    assert.equal(r.plan.after.length, r.plan.before.length - 2);
    assert.doesNotMatch(r.tasks.join(), /blog|gallery/i);
    assert.match(r.plan.reply, /Remove from the scope: Include a blog/);
  }
});
test("an explicit substitution updates the original item in place", () => {
  for (const [original, message, result, gone] of [
    [
      fitness,
      "Build it for iOS instead of Android.",
      /fitness app for iOS$/,
      /Android/,
    ],
    [
      fitness,
      "Make it an iOS app, not Android.",
      /fitness app for iOS$/,
      /Android/,
    ],
    [
      dashboard,
      "Use Apple login instead of Google login.",
      /Apple login/,
      /Google/,
    ],
    [bakery, "Replace the blog with a forum.", /forum/, /blog/],
    [logo, "Deliver PDF instead of PNG.", /PDF/, /PNG/],
  ] as const) {
    const r = replay(original, message);
    assert.deepEqual(r.kinds, ["Changed"], message);
    assert.equal(r.tasks.length, r.plan.before.length);
    assert.ok(
      r.tasks.some((t) => result.test(t)),
      r.tasks.join(),
    );
    assert.doesNotMatch(r.tasks.join(), gone);
  }
});
test("quantities, owners and deferrals are compared as facts", () => {
  assert.deepEqual(replay(logo, "Design three logos.").kinds, ["Changed"]);
  const owner = replay(bakery, "I will write the copy myself.");
  assert.equal(owner.changes[0].prior?.value, "You will write the copy");
  assert.equal(owner.kinds[0], "Changed");
  const refusal = replay(logo, "I will not supply the sketch.");
  assert.ok(open(refusal.changes[0]));
  assert.match(refusal.plan.reply, /Who will take care of this/);
  assert.match(
    replay(bakery, "Move the blog to phase 2.").tasks.join(),
    /blog in phase 2/,
  );
});
test("a protected component covers any work on it", () => {
  const r = replay(api, "Please migrate the database to Postgres.");
  assert.deepEqual(r.kinds, ["Reversal"]);
});

test("a message that contradicts itself raises one question", () => {
  for (const [original, message, pattern] of [
    [
      fitness,
      "Launch by 15 February 2027. Launch by 20 March 2027.",
      /more than one date/,
    ],
    [fitness, "Budget ₹90,000. Budget ₹95,000.", /more than one budget/],
    [
      bakery,
      "Add live chat. No live chat.",
      /requests and rules out “live chat”/,
    ],
    [bakery, "Add the blog. Remove the blog.", /requests and rules out/],
    [
      brand,
      "Make it minimalist, not modern. Then make it bold.",
      /minimalist.*bold/,
    ],
  ] as const) {
    const r = replay(original, message);
    assert.deepEqual(r.kinds, ["Conflict"], message);
    assert.ok(!r.changes[0].allow);
    assert.equal(r.plan.questions.length, 1);
    assert.match(r.plan.questions[0], pattern);
    assert.ok(r.kept);
  }
});
test("an explicit correction inside the message wins", () => {
  const r = replay(
    fitness,
    "Launch by 15 February 2027. Actually, make it 20 February 2027.",
  );
  assert.deepEqual(r.kinds, ["Changed"]);
  assert.equal(shift(r.changes[0]), "8 days earlier");
  const off = replay(
    bakery,
    "Add online payments. Actually, no online payments for now.",
  );
  assert.deepEqual(off.kinds, ["New exclusion"]);
});
test("a wrong recollection of the original is questioned, not applied", () => {
  const r = replay(
    fitness,
    "Budget stays at ₹1,50,000. We still launch by 15 March 2027. As agreed, include online payments in the first release.",
  );
  assert.deepEqual(r.kinds, ["Conflict", "Conflict", "Conflict"]);
  assert.ok(r.changes.every((c) => !c.allow));
  assert.match(r.plan.reply, /₹1,50,000.*₹1,20,000.*Which one is right/);
});
test("more work for less money or time asks what to protect", () => {
  const r = replay(
    fitness,
    "Budget is now ₹80,000. Launch by 1 February 2027. Add a trainer dashboard.",
  );
  assert.match(r.plan.reply, /smaller budget and an earlier date/);
  assert.doesNotMatch(
    replay(bakery, "Budget is now $2,000. Drop the blog.").plan.reply,
    /protect first/,
  );
});
test("a follow-up can settle a conflict in the original", () => {
  const r = replay(
    "Build a store app. Launch by 1 May 2027. Launch by 15 May 2027. Budget ₹25,000. Budget ₹30,000.",
    "Launch by 15 May 2027. The budget is ₹30,000.",
  );
  assert.deepEqual(r.kinds, ["Clarification", "Clarification"]);
  for (const category of ["Budget", "Timeline"])
    assert.equal(
      r.plan.claims.filter((c) => c.category === category).length,
      1,
    );
});

test("tentative, conditional and reported requests stay locked", () => {
  for (const [original, message] of [
    [
      fitness,
      "Maybe add diet plans later. We might increase the budget to ₹1,50,000.",
    ],
    [
      fitness,
      "Could we launch by 10 February 2027? What about online payments?",
    ],
    [fitness, "Payment gateway bhi chahiye shayad."],
    [
      fitness,
      "My boss says we need a blog. Our investor wants online payments.",
    ],
    [bakery, "If the budget allows, add delivery tracking."],
    [bakery, "My partner thinks we should drop the blog."],
    [bakery, "Do we really need the blog? Maybe drop the photo gallery."],
    [dashboard, "The dashboard is probably fine."],
    [api, "The login error is fixed now."],
    [api, "If the rate limiting is hard, skip it."],
    [posters, "I'm not sure about vintage anymore."],
    [shop, "Not sure if PayPal works in our country."],
    [shop, "We rethought the blog, please add it."],
  ]) {
    const r = replay(original, message);
    assert.ok(r.changes.length, message);
    assert.ok(r.changes.every(open), message + r.kinds);
    assert.ok(r.kept, message);
    assert.equal(r.plan.questions.length, r.changes.length, message);
  }
});
test("doubt about agreed work links to that work", () => {
  for (const [original, message, value] of [
    [fitness, "Not sure about the launch date.", "Launch by 28 February 2027"],
    [fitness, "Reduce the budget a bit.", "Budget ₹1,20,000"],
    [bakery, "Do we really need the blog?", "Include a blog"],
    [bakery, "My partner thinks we should drop the blog.", "Include a blog"],
    [api, "The login error is fixed now.", "Fix the login error in our API"],
    [shop, "We rethought the blog, please add it.", "No blog"],
  ])
    assert.equal(replay(original, message).changes[0].prior?.value, value);
});
test("inexact values ask for the exact one", () => {
  for (const [original, message, pattern] of [
    [fitness, "Launch a week earlier.", /exact date/],
    [fitness, "Launch by 15 February.", /including the year/],
    [fitness, "Increase the budget by ₹10,000.", /new total/],
    [shop, "Same scope as before but cheaper please.", /total budget/],
    [logo, "Deliver by 5 June 2027 or 10 June 2027.", /more than one date/],
  ] as const) {
    const r = replay(original, message);
    assert.ok(r.changes.filter(open).length === 1, message + r.kinds);
    assert.match(r.plan.questions[0], pattern);
    assert.ok(r.kept);
  }
});
test("an ambiguous reference offers both readings", () => {
  const original =
    "Build a website with a photo gallery and a video gallery. Budget $900.";
  const message = "Remove the gallery.";
  const r = replay(original, message);
  assert.ok(open(r.changes[0]));
  assert.match(r.plan.reply, /photo gallery” or “a video gallery/);
  // Picking the match by hand settles which one the client meant.
  const video = r.base.find((c) => /video/.test(c.value))!;
  const [linked] = compare(r.base, analyse(message).claims, {
    [r.changes[0].next.id]: video.id,
  });
  assert.equal(linked.kind, "Reversal");
  assert.ok(linked.allow);
});
test("a trailing maybe does not weaken the rest of the sentence", () => {
  const r = replay(
    fitness,
    "Hey, so we talked internally and we need workout tracking, a trainer dashboard and push notifications, budget stays at ₹1,20,000 but launch by 15 March 2027, and maybe a web version later",
  );
  assert.deepEqual(r.kinds, [
    "Repeated",
    "New request",
    "New request",
    "Repeated",
    "Changed",
    "Uncertain",
  ]);
  assert.ok(replay(fitness, "Add chat, but maybe later.").changes.every(open));
});

// Gemini returns short noun phrases and may choose different categories.
const claim = (
  id: string,
  category: Category,
  value: string,
  source: string,
  quote: string,
  status: Status = "Confirmed",
): Claim => {
  const at = source.indexOf(quote);
  const start = Array.from(source.slice(0, at)).length;
  return {
    id,
    category,
    value,
    status,
    reason: status === "Confirmed" ? "" : "Needs confirmation.",
    evidence: [{ quote, start, end: start + Array.from(quote).length }],
  };
};
test("the same rules hold for model-shaped findings", () => {
  const base = [
    claim(
      "R01",
      "Deliverable",
      "Fitness app for Android",
      fitness,
      "Build a fitness app for Android",
    ),
    claim(
      "R02",
      "Feature",
      "Workout tracking",
      fitness,
      "Add workout tracking",
    ),
    claim(
      "R03",
      "Exclusion",
      "No online payments in the first release",
      fitness,
      "No online payments in the first release",
    ),
    claim("R04", "Budget", "₹1,20,000", fitness, "Budget ₹1,20,000"),
  ];
  const s =
    "Track workouts please. Add workout sharing. Make it an iOS app, not Android. Budget stays at ₹1,50,000. Integrate a payment gateway.";
  const changes = compare(
    base,
    replayFindings(fitness, s, [
      claim("N1", "Feature", "Track workouts", s, "Track workouts please."),
      claim("N2", "Feature", "Workout sharing", s, "Add workout sharing."),
      claim("N3", "Deliverable", "iOS app", s, "Make it an iOS app"),
      claim("N4", "Exclusion", "Not Android", s, "not Android"),
      claim("N5", "Budget", "₹1,50,000", s, "Budget stays at ₹1,50,000"),
      claim(
        "N6",
        "Feature",
        "Payment gateway",
        s,
        "Integrate a payment gateway",
      ),
    ]),
  );
  assert.deepEqual(
    changes.map((c) => [c.kind, c.prior?.id]),
    [
      ["Repeated", "R02"],
      ["New request", undefined],
      ["Changed", "R01"],
      ["Conflict", "R04"],
      ["Reversal", "R03"],
    ],
  );
  assert.equal(changes[2].next.value, "Fitness app for iOS");
  for (const c of changes)
    for (const e of c.next.evidence) assert.ok(anchored(s, e));
});
test("wording a model leaves out of its quote still counts", () => {
  const cases = [
    [
      "We still launch by 15 March 2027 as agreed.",
      "Timeline",
      "launch by 15 March 2027",
      "Conflict",
    ],
    ["My boss says we need a blog.", "Feature", "we need a blog", "Uncertain"],
    [
      "If the budget allows, add a leaderboard.",
      "Feature",
      "add a leaderboard",
      "Uncertain",
    ],
  ] as const;
  for (const [s, category, quote, kind] of cases) {
    const [change] = compare(
      analyse(fitness).claims,
      replayFindings(fitness, s, [claim("N1", category, quote, s, quote)]),
    );
    assert.equal(change.kind, kind, s);
    assert.ok(!change.allow);
    assert.ok(anchored(s, change.next.evidence[0]));
  }
});
test("named phases keep separate dates", () => {
  const original =
    "Build a CRM dashboard. Phase 1 by 1 October 2027. Phase 2 by 1 December 2027. Budget ₹2 lakh.";
  const r = replay(original, "Phase 1 by 15 October 2027.");
  assert.deepEqual(r.kinds, ["Changed"]);
  assert.equal(shift(r.changes[0]), "14 days later");
  assert.match(
    r.plan.claims.map((c) => c.value).join(),
    /Phase 1 by 15 October 2027.*Phase 2 by 1 December 2027/,
  );
});
test("choosing one of two agreed formats only removes the other", () => {
  const r = replay(
    "Produce a podcast intro. Deliver WAV and MP3 files. Playful style. Budget $400.",
    "Only MP3 is needed, not WAV. Make it more serious, less playful.",
  );
  assert.doesNotMatch(r.tasks.join(), /WAV|playful/i);
  assert.match(r.tasks.join(), /MP3/);
  assert.ok(!r.kinds.includes("Repeated"));
});
test("evidence stays exact after emoji, bullets and list numbers", () => {
  const s = "🙂🙂 Hi!\n• Drag and drop uploads\n2. Drop the blog 🎉";
  const r = replay(bakery, s);
  assert.ok(!r.tasks.some((t) => /^drop/i.test(t)));
  assert.equal(r.changes.at(-1)?.kind, "Reversal");
});

const dated =
  "Build a modern website for my clothing brand with a contact form. I will supply the photos. My budget is ₹25,000. Launch by 10 May 2027.";
const design = (r: ReturnType<typeof replay>) =>
  r.changes.filter((c) => c.next.category === "Design");
test("a new style on the agreed website is one design decision", () => {
  for (const message of [
    "Build a vintage website",
    "I want a vintage website.",
    "vintage website",
    "Make the website vintage.",
    "The website should be vintage.",
    "Can we go with a vintage website?",
    "Change the design to vintage.",
    "Let's do vintage instead.",
    "We changed our mind, we need a vintage style website now",
  ])
    for (const original of ["Build a modern website", dated]) {
      const r = replay(original, message);
      assert.deepEqual(r.kinds, ["Design change"], message);
      assert.equal(r.changes[0].prior?.value, "modern", message);
      assert.equal(r.changes[0].next.value, "vintage", message);
      assert.ok(!r.changes[0].allow, message);
      assert.ok(r.kept, message);
      assert.match(r.plan.reply, /vintage.*modern.*combine/, message);
    }
});
test("naming both styles settles which one wins", () => {
  for (const message of [
    "I want it vintage instead of modern.",
    "Actually I want a vintage website instead of a modern one.",
    "vintage not modern",
    "Modern is out, vintage is in.",
    "Change the website from modern to vintage.",
    "Scrap the modern idea, we're going vintage.",
    "I said modern earlier but now I want a vintage website",
    "og was modern, new one is vintage",
  ]) {
    const r = replay(dated, message);
    assert.deepEqual(r.kinds, ["Design change"], message);
    assert.ok(r.changes[0].allow, message);
    assert.ok(r.kept, message);
    const styles = r.plan.claims
      .filter((c) => c.category === "Design")
      .map((c) => c.value + " " + c.status);
    assert.deepEqual(styles, ["vintage Unclear"], message);
    assert.match(r.plan.reply, /Design direction: modern → vintage/, message);
  }
});
test("undecided, clashing and second-hand styles stay locked", () => {
  for (const [message, kind, question] of [
    ["Make it modern. Make it vintage.", "Conflict", /modern.*vintage/],
    ["modern or vintage, I can't decide", "Design change", /modern” or “vint/],
    ["Keep it modern but with vintage touches.", "Design change", /both/],
    ["My sister thinks it should look vintage.", "Design change", /Someone/],
    ["I don't want a modern look anymore.", "Reversal", /Which style/],
  ] as const) {
    const r = replay(dated, message);
    assert.deepEqual(r.kinds, [kind], message);
    assert.ok(!r.changes[0].allow, message);
    assert.match(r.plan.questions.join(), question, message);
  }
  for (const message of [
    "Keep it modern.",
    "Build a modern website.",
    "Not vintage please.",
  ])
    assert.deepEqual(replay(dated, message).kinds, ["Repeated"], message);
});
test("a style belongs to the item it describes", () => {
  const r = replay(dated, "Keep it modern but make the logo vintage.");
  assert.equal(design(r)[0].kind, "Repeated");
  assert.equal(design(r)[1].prior, undefined);
  assert.match(r.plan.questions.join(), /vintage.*logo/);
  // Goods and business history are not design requests.
  for (const message of [
    "We sell vintage shoes.",
    "In business since the 90s.",
  ])
    assert.equal(design(replay(dated, message)).length, 0, message);
});
test("approving a style never drops the item that carried it", () => {
  const base: Claim[] = [
    {
      id: "R01",
      category: "Deliverable",
      value: "Modern website for a shop",
      status: "Confirmed",
      reason: "",
      evidence: [{ quote: "a modern website for a shop", start: 8, end: 35 }],
    },
  ];
  const message = "Make it vintage, not modern.";
  const changes = compare(
    base,
    replayFindings(
      "I want a modern website for a shop",
      message,
      analyse(message).claims,
    ),
  );
  const plan = preview(base, changes, { [changes[0].next.id]: "propose" });
  assert.deepEqual(
    plan.after.map((c) => c.value),
    ["Vintage website for a shop"],
  );
});
test("two clashing styles in one brief are an open question", () => {
  const styles = (s: string) =>
    analyse(s).claims.filter((c) => c.category === "Design");
  const both = styles(
    "Build a modern website for my bakery with a vintage feel.",
  );
  assert.equal(both.length, 2);
  for (const c of both) assert.match(c.question ?? "", /modern.*vintage/);
  assert.deepEqual(
    styles("Build a modern website. Actually make it vintage.").map(
      (c) => c.value,
    ),
    ["vintage"],
  );
  assert.doesNotMatch(
    styles("Create a clean and modern website.")[0].question ?? "",
    /mix of both/,
  );
});
test("protecting an item is not a request to remove it", () => {
  const r = replay(dashboard, "Use Apple login. Don't remove Google login.");
  assert.ok(r.kept);
  assert.deepEqual(r.kinds, ["Provider change", "Repeated"]);
});
test("a direction that contradicts its own number needs an answer", () => {
  for (const [message, question] of [
    ["Increase the budget to ₹1,00,000.", /higher budget.*lower budget/],
    ["Reduce the budget to ₹1,50,000.", /lower budget.*higher budget/],
    ["Move the launch forward to 15 March 2027.", /earlier date.*later date/],
  ] as const) {
    const r = replay(fitness, message);
    assert.deepEqual(r.kinds, ["Conflict"], message);
    assert.ok(r.kept, message);
    assert.match(r.plan.questions.join(), question, message);
  }
  assert.deepEqual(replay(fitness, "Reduce the budget to ₹1,00,000.").kinds, [
    "Changed",
  ]);
});
test("work that a message undoes, resizes or renumbers", () => {
  const files = "Design a logo. Deliver SVG and PNG. Two revision rounds.";
  const undone = replay(
    files,
    "Deliver JPG instead of PNG. Actually PNG is fine.",
  );
  assert.deepEqual(undone.kinds, ["Conflict"]);
  assert.ok(undone.kept);
  const rounds = replay(
    files,
    "Three revision rounds. Two revision rounds is enough.",
  );
  assert.deepEqual(rounds.kinds, ["Conflict"]);
  assert.match(rounds.plan.questions.join(), /different numbers/);
  const video = "Edit a 2 minute product video with English captions.";
  assert.deepEqual(replay(video, "Make it 3 minutes.").tasks, [
    "Edit a 3 minute product video",
    "English captions",
  ]);
  assert.deepEqual(
    replay(video, "Captions in Spanish instead of English.").tasks,
    ["Edit a 2 minute product video", "Spanish captions"],
  );
  const menu = replay(
    "Design a menu. No photography. Budget €600.",
    "Budget is €600 including photography.",
  );
  assert.match(menu.plan.questions.join(), /No photography/);
});
test("a restyled website keeps its purpose and its parts", () => {
  const r = replay(
    "modern website for my shoe store, budget $700",
    "I want retro website. budget $700.",
  );
  assert.deepEqual(r.kinds, ["Design change", "Repeated"]);
  const identity = replay(
    "Create a modern brand identity: one logo, business cards and a letterhead.",
    "We already have a logo so skip that.",
  );
  assert.deepEqual(identity.kinds, ["Reversal"]);
  assert.equal(identity.tasks.length, identity.plan.before.length - 1);
  assert.match(identity.tasks.join(), /identity.*business cards.*letterhead/);
});
