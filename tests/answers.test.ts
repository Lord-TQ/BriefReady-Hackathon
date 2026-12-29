import { test } from "node:test";
import assert from "node:assert/strict";
import { analyse, sections, tasks } from "../src/pipeline";
import { anchored } from "../src/extract";
import {
  applyAnswers,
  asks,
  choices,
  pack,
  readReply,
  reply,
  unpack,
} from "../src/answers";

const request = "🙂 Build a modern website quickly";
// Answer by a fragment of the question, as a client would read it.
function answer(
  source: string,
  given: [RegExp, string][],
  from = analyse(source),
) {
  const list = asks(from.questions);
  const answers = Object.fromEntries(
    given.map(([q, text]) => {
      const a = list.find((x) => q.test(x.question));
      assert.ok(a, "not asked: " + q);
      return [a.id, text];
    }),
  );
  const next = applyAnswers(from, from.claims, list, answers);
  for (const c of next.claims)
    for (const e of c.evidence) assert.ok(anchored(next.source, e), e.quote);
  assert.ok(next.source.startsWith(from.source));
  return next;
}
const body = (r: ReturnType<typeof answer>) =>
  sections(r.claims)
    .map((s) => s.title + "\n" + s.body)
    .join("\n");

test("client answers confirm the brief and bring up the next questions", () => {
  const r = answer(request, [
    [/able to do/, "Contact form, Book online, no blog"],
    [/pages/, "Home, About"],
    [/delivery date/, "12 March 2027"],
    [/website copy/, "I will provide them"],
    [/style/, "Like our printed menu, navy and cream"],
  ]);
  assert.equal(r.request, request);
  assert.deepEqual(
    tasks(r.claims).map((c) => c.value),
    ["Build a website", "Contact form", "Book online"],
  );
  assert.match(
    body(r),
    /no blog[\s\S]*12 March 2027[\s\S]*Client will provide/,
  );
  assert.match(r.questions.map((c) => c.question).join(), /budget.*complete/i);
  assert.equal(new Set(r.claims.map((c) => c.id)).size, r.claims.length);
});
test("vague or undecided answers stay open", () => {
  for (const [q, text] of [
    [/delivery date/, "as soon as possible"],
    [/delivery date/, "next month"],
    [/pages/, "Not sure yet"],
    [/pages/, "yes"],
    [/style/, "modern"],
    [/website copy/, "Maybe my cousin"],
  ] as [RegExp, string][]) {
    const before = analyse(request);
    const r = answer(request, [[q, text]]);
    assert.equal(
      r.claims.filter((c) => c.status === "Confirmed").length,
      before.claims.filter((c) => c.status === "Confirmed").length,
      text,
    );
    assert.equal(r.questions.length, 5, text);
  }
  const first = answer(request, [
    [/able to do/, "Contact form"],
    [/pages/, "Home"],
  ]);
  const vague = answer(request, [[/budget/, "around 20000"]], first);
  assert.match(
    vague.questions.map((c) => c.question).join(),
    /amount and currency/,
  );
  const exact = answer(request, [[/currency/, "₹20,000"]], vague);
  assert.match(body(exact), /Budget\n₹20,000/);
});
test("yes and no settle whether an item is included", () => {
  const source = "Build a website with a blog. No blog. Home page only.";
  assert.match(
    tasks(answer(source, [[/be in scope/, "Yes"]]).claims)
      .map((c) => c.value)
      .join(),
    /blog/,
  );
  const no = answer(source, [[/be in scope/, "No"]]);
  assert.doesNotMatch(
    tasks(no.claims)
      .map((c) => c.value)
      .join(),
    /blog/,
  );
  assert.match(body(no), /No blog/);
});
test("a client reply survives the round trip and ordinary email replies", () => {
  const list = asks(analyse(request).questions);
  assert.deepEqual(unpack(pack(list)), list);
  for (const bad of ["", "abc", "%%%", pack([])])
    assert.equal(unpack(bad), undefined);
  const answers = {
    [list[0].id]: "Buy online\nand contact us",
    [list[3].id]: "1 May 2027",
  };
  assert.deepEqual(readReply(reply(list, answers), list), answers);
  assert.deepEqual(
    readReply("Hi!\n1. Buy online\n4) 1 May 2027\n9. ignored", list),
    {
      [list[0].id]: "Buy online",
      [list[3].id]: "1 May 2027",
    },
  );
  assert.deepEqual(readReply("Sounds good, thanks", list), {});
  assert.ok(choices(list[0]).many);
});
