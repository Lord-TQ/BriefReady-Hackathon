import { test } from "node:test";
import assert from "node:assert/strict";
import { semantic } from "../gemini";
import { asks, choices, pack, unpack, applyAnswers } from "../src/answers";
import { anchored } from "../src/extract";
import { analyse, tasks } from "../src/pipeline";
const make = (category: string, value: string, quote: string) => ({
  category,
  value,
  quote,
  status: "Confirmed",
  reason: "",
  question: "",
});
test("Gemini preserves original evidence and translates surviving questions in two calls", async () => {
  const source = "🚀 वेबसाइट चाहिए। ऑनलाइन भुगतान नहीं चाहिए। बजट ₹२५,००० है।";
  let calls = 0;
  const r = await semantic(source, async (_, data) => {
    calls++;
    if (calls === 1)
      return [
        make("Deliverable", "Website", "वेबसाइट चाहिए"),
        make("Exclusion", "No online payments", "ऑनलाइन भुगतान नहीं चाहिए"),
        make("Budget", "₹२५,०००", "बजट ₹२५,००० है"),
      ];
    const questions = (data as { questions: { index: number }[] }).questions;
    return {
      reject: [],
      omitted: false,
      language: "hi",
      translations: questions.map(({ index }) => ({
        index,
        text: "कृपया स्पष्ट करें?",
      })),
    };
  });
  assert.equal(calls, 2);
  assert.equal(r.language, "hi");
  assert.deepEqual(
    tasks(r.claims).map((c) => c.value),
    ["Website"],
  );
  assert.ok(
    r.claims.every((c) => c.evidence.every((e) => anchored(source, e))),
  );
  const list = asks(r.questions);
  assert.ok(list.length && list.every((a) => a.question.includes("कृपया")));
  assert.deepEqual(unpack(pack(list)), list);
  const pages = list.find((a) => a.canonical?.includes("Which pages"));
  assert.ok(pages && choices(pages).options.includes("Home"));
});
test("reversed negation and changed native digits do not become agreements", async () => {
  const bad = [
    make("Feature", "Checkout", "चेकआउट नको"),
    make("Budget", "₹५००", "₹२००"),
  ];
  let calls = 0;
  const r = await semantic("चेकआउट नको. ₹२००", async () =>
    ++calls < 3 ? bad : { reject: [], omitted: true },
  );
  assert.equal(calls, 3);
  assert.ok(!r.claims.some((c) => c.status === "Confirmed"));
});
test("ambiguous translations fall back to English and warn", async () => {
  let i = 0;
  const r = await semantic("वेबसाइट चाहिए", async () =>
    i++
      ? {
          reject: [],
          omitted: false,
          language: "hi",
          translations: [
            { index: 0, text: "₹500" },
            { index: 99, text: "invalid" },
          ],
        }
      : [make("Deliverable", "Website", "वेबसाइट चाहिए")],
  );
  assert.ok(
    r.questions.length && r.questions.every((c) => !c.localizedQuestion),
  );
  assert.ok(r.warnings.some((w) => w.includes("English")));
});
test("an undecided Hindi response stays open", () => {
  const r = analyse("Build a website for a shop.");
  const q = asks(r.questions);
  const next = applyAnswers(r, r.claims, q, { [q[0].id]: "पता नहीं" });
  assert.equal(next.claims.find((c) => c.id === q[0].id)?.status, "Unclear");
});
import { sections } from "../src/pipeline";
test("exclusion labels cannot read as a requested feature in the brief", () => {
  const r = analyse("Build a website. No checkout.");
  const ex = r.claims.find((c) => c.category === "Exclusion")!;
  const section = sections([{ ...ex, value: "Online payment" }]).find((s) =>
    s.title.includes("exclusions"),
  );
  assert.equal(section?.body, "Excluded: Online payment");
});
