// The whole way from a client's request to work a developer may start.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyAnswers, asks, matchAnswers } from "../src/answers";
import { analyse } from "../src/pipeline";
import { analysed, serve } from "./service";

type Task = { title: string; state: string };
const ready = "Ready for development";

test("a request becomes approved work, and a changed one needs approval again", async (t) => {
  const { owner, developer, client, stranger, records, at } = await serve(t);
  const ok = async (call: ReturnType<typeof owner>, status = 200) => {
    const { body, status: got } = await call;
    assert.equal(got, status, JSON.stringify(body));
    return body;
  };
  const save = async (state: unknown) =>
    ok(
      owner("PATCH", at, {
        version: (await ok(owner("GET", at))).version,
        state,
      }),
    );
  const board = async () =>
    Object.fromEntries(
      (await ok(developer("GET", at + "/readiness"))).tasks.map(
        (task: Task) => [task.title, task.state],
      ),
    );

  // The client asks. The developer analyses the client's exact words.
  const text =
    "Create a mobile app for our gym. Add a photo gallery. Budget $900.";
  const request = await ok(
    client("POST", records, { kind: "request", title: "New app", text }),
    201,
  );
  const received = await ok(owner("GET", records + "/" + request.number));
  assert.equal(received.content.text, text);
  const first = { ...analyse(received.content.text), sourceRevision: 1 };
  assert.ok(first.questions.length > 1);
  await save(analysed(text, { result: first }));

  // Nothing is ready before the open decisions and the approval.
  assert.equal(
    (await board())["Create a mobile app for our gym"],
    "Blocked by dependency",
  );
  assert.equal((await board())["Add a photo gallery"], "Awaiting approval");

  // The client answers the ranked questions.
  const ids = first.questions.map((q) => q.id);
  const version = (await ok(owner("GET", at))).version;
  const sent = await ok(
    owner("POST", records, {
      kind: "questions",
      title: "Questions",
      version,
      ids,
    }),
    201,
  );
  const answers = Object.fromEntries(
    first.questions.map((q) => [
      q.id,
      q.decision === "app.platforms"
        ? "Android and iOS"
        : q.decision === "app.accounts"
          ? "With an email address and password"
          : q.category === "Timeline"
            ? "30 June 2027"
            : "The gym manager approves it",
    ]),
  );
  await ok(
    client("PATCH", records + "/" + sent.number, {
      status: "answered",
      answers,
    }),
  );
  const back = await ok(owner("GET", records + "/" + sent.number));
  const matched = matchAnswers(
    back.content.questions,
    back.reply.answers,
    first.claims,
  );
  assert.deepEqual(matched.left, []);
  const second = applyAnswers(
    first,
    first.claims,
    matched.list,
    matched.answers,
  );
  await save(analysed(text, { result: second }));
  assert.deepEqual(
    [...new Set(Object.values(await board()))],
    ["Awaiting approval"],
  );

  // The client approves the scope, and only now can the developer start.
  const propose = async () =>
    (
      await ok(
        owner("POST", records, {
          kind: "scope",
          title: "Scope",
          version: (await ok(owner("GET", at))).version,
        }),
        201,
      )
    ).number;
  const scope = await propose();
  assert.equal(
    (await owner("PATCH", records + "/" + scope, { status: "approved" }))
      .status,
    403,
  );
  await ok(client("PATCH", records + "/" + scope, { status: "approved" }));
  assert.deepEqual([...new Set(Object.values(await board()))], [ready]);
  assert.equal((await stranger("GET", at + "/readiness")).status, 404);
  assert.equal((await client("GET", at + "/readiness")).status, 403);

  // Reopened, the project still has its findings and decisions.
  const saved = await ok(developer("GET", at));
  assert.deepEqual(
    saved.state.result.claims,
    JSON.parse(JSON.stringify(second.claims)),
  );
  assert.equal(saved.approvedScope, scope);

  // The gallery changes. Its old approval does not cover the new work, and the
  // untouched app stays approved.
  const gallery = "Add a photo gallery";
  const changed = text.replace(gallery, "Add a video gallery");
  const third = { ...analyse(changed), sourceRevision: 1 };
  const again = applyAnswers(
    third,
    third.claims,
    asks(third.claims.filter((c) => c.status !== "Confirmed")),
    answers,
  );
  await save(analysed(changed, { result: again }));
  const after = await board();
  assert.equal(after["Add a video gallery"], "Awaiting approval");
  assert.equal(after["Create a mobile app for our gym"], ready);
  await ok(
    client("PATCH", records + "/" + (await propose()), { status: "approved" }),
  );
  assert.equal((await board())["Add a video gallery"], ready);
});
