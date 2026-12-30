import { test } from "node:test";
import assert from "node:assert/strict";
import { analyse } from "../src/pipeline";
import { anchored } from "../src/extract";
test("classification retains mixed intents and exact Unicode offsets", () => {
  const s =
    "🚀 I already have a React website. Add Google login and fix the slow dashboard. No checkout.";
  const c = analyse(s).classification!;
  assert.equal(c.state, "Existing project");
  assert.equal(c.domains[0].label, "Web development");
  assert.deepEqual(
    c.intents.map((x) => x.label),
    ["Fix", "Feature addition", "Performance"],
  );
  for (const h of [...c.domains, ...c.intents, ...c.scopes])
    assert.ok(anchored(s, h.evidence));
});
test("partial state and unknown routing", () => {
  assert.equal(
    analyse("Finish my half-built website").classification?.state,
    "Partially developed",
  );
  assert.equal(analyse("Can you help?").classification?.state, "State unknown");
  assert.deepEqual(analyse("Can you help?").classification?.domains, []);
});
import { applyAnswers, asks } from "../src/answers";
import { understand } from "../src/understand/workItems";
test("separate tasks with a single budget and no excluded work", () => {
  const r = analyse(
    "I already have a React website. Add Google login and fix the slow loading dashboard. No checkout. Budget capped at $2,000.",
  );
  assert.equal(r.workItems?.length, 2);
  assert.equal(r.constraintIds?.length, 2);
  for (const w of r.workItems!) {
    assert.ok(r.claims.some((c) => c.id === w.claimId));
    assert.ok(w.evidence.every((e) => anchored(r.source, e)));
  }
});
test("split coordinated provisional actions without confirming them", () => {
  const task = "Add login and fix search";
  const r = understand(task, [
    {
      id: "R01",
      category: "Feature",
      value: task,
      status: "Unclear",
      reason: "pending",
      evidence: [{ quote: task, start: 0, end: task.length }],
    },
  ]);
  assert.deepEqual(
    r.workItems.map((w) => w.task),
    ["Add login", "fix search"],
  );
  assert.ok(r.workItems.every((w) => w.status === "Unclear"));
});
test("answers refresh work items", () => {
  const r = analyse("Build a modern website quickly");
  const list = asks(r.questions);
  const next = applyAnswers(r, r.claims, list, {
    [list.find((a) => a.question.includes("able to do"))!.id]:
      "Contact form, Book online, no blog",
  });
  assert.deepEqual(
    next.workItems?.map((w) => w.task),
    ["Build a website", "Contact form", "Book online"],
  );
});
import { typed, traceEvidence, join, locate } from "../src/origin";
import { span } from "../src/extract";
test("duplicate quotes resolve to the exact attachment and stale evidence is rejected", () => {
  const parts = [
    typed("🚀 Login"),
    {
      name: "plan.pdf",
      kind: "application/pdf",
      segments: [{ location: 3, text: "Login" }],
    },
  ];
  const s = join(parts),
    e = span(s, s.lastIndexOf("Login"), "Login");
  assert.equal(locate(parts, [e]), "plan.pdf · Page 3");
  assert.deepEqual(traceEvidence(parts, [e])[0].ranges, [{ start: 0, end: 5 }]);
  assert.deepEqual(traceEvidence(parts, [{ ...e, quote: "Other" }]), []);
});
test("split speech retains both original cues", () => {
  const parts = [
    {
      name: "voice.wav",
      kind: "audio/wav",
      segments: [
        { text: "Add a", location: 0 },
        { text: "form", location: 2 },
      ],
    },
  ];
  const s = join(parts);
  assert.deepEqual(
    traceEvidence(parts, [span(s, 0, s)]).map((t) => t.location),
    [0, 2],
  );
});

test("provenance identifies only labels written in reviewed speaker cues", () => {
  const parts = [
    {
      name: "meeting.wav",
      kind: "audio/wav",
      segments: [
        { location: 2.5, text: "Client: 🚀 Add a dashboard." },
        {
          location: null,
          text: "Developer: I'd prefer a redesign.\nClient: Keep the current layout.",
        },
      ],
    },
  ];
  const source = join(parts);
  const quote = "Add a dashboard";
  const passage = span(source, source.indexOf(quote), quote);
  const [first] = traceEvidence(parts, [passage]);
  assert.equal(first.location, 2.5);
  assert.equal(first.speakerLabel, "Client");
  assert.equal(locate(parts, [passage]), "meeting.wav · 0:02 · Client");
  const mixed = "Keep the current layout";
  const [second] = traceEvidence(parts, [
    span(source, source.indexOf(mixed), mixed),
  ]);
  assert.equal(second.location, null);
  assert.equal(second.speakerLabel, undefined);
});
for (const s of [
  "Mujhe ek website chahiye jisme products dikhe but online payment nahi chahiye.",
  "मुझे एक वेबसाइट चाहिए जिसमें उत्पाद दिखें लेकिन ऑनलाइन भुगतान नहीं चाहिए।",
  "मला एक वेबसाईट हवी आहे ज्यात उत्पादने दिसावीत पण ऑनलाइन पेमेंट नको.",
]) {
  test("preserve exclusions and original language: " + s, () => {
    const r = analyse(s);
    assert.deepEqual(
      r.workItems?.map((w) => w.task),
      ["Website", "Display products"],
    );
    assert.ok(
      r.claims.some(
        (c) => c.category === "Exclusion" && c.status === "Confirmed",
      ),
    );
    assert.equal(r.classification?.domains[0].label, "Web development");
    assert.ok(r.claims.every((c) => c.evidence.every((e) => anchored(s, e))));
  });
}
test("uncertain mixed requests do not become commitments", () => {
  const r = analyse("Mujhe website chahiye aur login chahiye?");
  assert.ok(r.workItems?.length);
  assert.ok(r.workItems?.every((w) => w.status === "Unclear"));
});
test("possible future checkout stays out of current intent", () => {
  const r = analyse("Build a website. Maybe add checkout later.");
  assert.deepEqual(
    r.classification?.intents.map((h) => h.label),
    ["Build"],
  );
});
