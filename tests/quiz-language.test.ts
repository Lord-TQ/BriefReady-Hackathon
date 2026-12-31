import { test } from "node:test";
import assert from "node:assert/strict";
import { semantic } from "../gemini";
import { asks, pack, unpack } from "../src/answers";
import { analysed, serve } from "./service";

const english =
  "Hi, build a modern website for my shop in Pune. Budget ₹30,000.";
const hindi = "आपको कौन से पेज चाहिए?";
const dev = /\p{Script=Devanagari}/u;

async function model(
  source: string,
  language: string,
  question: string,
  translation: string,
) {
  let calls = 0;
  const result = await semantic(source, async (_, input) => {
    if (++calls === 1)
      return [
        {
          category: "Design",
          status: "Unclear",
          value: "modern",
          quote: "modern",
          reason: "Style needs details",
          question,
        },
      ];
    const { questions } = input as { questions: { index: number }[] };
    return {
      language,
      reject: [],
      omitted: false,
      translations: questions
        .slice(0, 2)
        .map(({ index }) => ({ index, text: translation })),
    };
  });
  assert.equal(calls, 2);
  return result;
}

for (const language of ["hi", "hi-IN", "hi-Latn", "mr", "en-IN", "und", "es"]) {
  test(
    "English intake keeps quiz and link in English despite reviewer tag " +
      language,
    async () => {
      const result = await model(english, language, "कौन सी शैली चाहिए?", hindi);
      const list = asks(result.claims.filter((c) => c.status !== "Confirmed"));
      assert.ok(list.some((q) => /modern/i.test(q.question)));
      assert.ok(list.every((q) => q.question && !dev.test(q.question)));
      assert.ok(
        unpack(pack(asks(result.questions)))!.every(
          (q) => !dev.test(q.question),
        ),
      );
      assert.doesNotMatch(result.language ?? "", /^(hi|mr)/);
      assert.equal(result.source, english);
    },
  );
}
test("a false Hinglish tag cannot introduce Roman Hindi either", async () => {
  const r = await model(
    english,
    "hi-Latn",
    "Which visual style?",
    "Kaun se pages chahiye?",
  );
  assert.ok(r.claims.every((c) => !c.localizedQuestion));
  assert.ok(r.claims.some((c) => c.question === "Which visual style?"));
});
test("Roman Hindi requests still receive Roman Hindi translations", async () => {
  const r = await model(
    "Mujhe modern website chahiye.",
    "hi-Latn",
    "Which style?",
    "Kaun sa style chahiye?",
  );
  assert.ok(
    r.claims.some((c) => c.localizedQuestion === "Kaun sa style chahiye?"),
  );
});
test("new quizzes shared from saved English projects ignore stale Hindi translations", async (t) => {
  const state = analysed(english);
  state.result.language = "hi";
  for (const c of state.result.claims)
    if (c.question) c.localizedQuestion = hindi;
  const { owner, client, records } = await serve(t, ":memory:", state);
  const sent = await owner("POST", records, { kind: "questions", version: 1 });
  assert.equal(sent.status, 201);
  const list = (await client("GET", records + "/1")).body.content.questions;
  assert.ok(list.length);
  assert.doesNotMatch(JSON.stringify(list), dev);
});
