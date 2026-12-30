import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test, type TestContext } from "node:test";
import express from "express";
import { projectRoutes } from "../projects";
import { openStore } from "../store";
import { applyAnswers, asks, matchAnswers, type Ask } from "../src/answers";
import { analyse } from "../src/pipeline";
import type { Result } from "../src/types";

const request = "Build a website for my clothing brand.";
const key = () => Buffer.alloc(32, 7);
// Removed once every server is closed. Windows cannot delete an open database.
const root = mkdtempSync(join(tmpdir(), "briefready-"));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

const analysed = (source: string, extra = {}) => ({
  source,
  sourceRevision: 1,
  result: { ...analyse(source), sourceRevision: 1 } as Result,
  ...extra,
});
// A project with an owner, a developer, two clients and an outsider.
async function serve(t: TestContext, path = ":memory:", state?: object) {
  const store = openStore(path, key);
  const server = express()
    .use("/api/projects", projectRoutes(store, 1000))
    .listen(0, "127.0.0.1");
  await once(server, "listening");
  let open = true;
  const stop = async () => {
    if (!open) return;
    open = false;
    server.close();
    server.closeAllConnections();
    store.close();
  };
  t.after(stop);
  const url =
    "http://127.0.0.1:" +
    (server.address() as AddressInfo).port +
    "/api/projects";
  async function browser() {
    let cookie = "";
    const call = async (method: string, path = "", body?: unknown) => {
      const res = await fetch(url + path, {
        method,
        headers: { cookie, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : undefined };
    };
    await call("GET");
    return call;
  }
  const owner = await browser();
  const { id } = (await owner("POST", "", { name: "Shop", state })).body;
  const at = "/" + id;
  async function member(role: string) {
    const call = await browser();
    const { token } = (await owner("POST", at + "/invites", { role })).body;
    assert.equal((await call("POST", "/join", { token })).status, 201);
    return call;
  }
  return {
    at,
    stop,
    owner,
    developer: await member("developer"),
    client: await member("client"),
    second: await member("client"),
    stranger: await browser(),
    records: at + "/records",
  };
}
type Call = Awaited<ReturnType<typeof serve>>["owner"];
const counts = async (call: Call, at: string) => {
  const { pending, inbox, version } = (await call("GET", at)).body;
  return { pending, inbox, version };
};

test("a client's request reaches the developer exactly as typed", async (t) => {
  const { at, records, owner, developer, client, stranger } = await serve(t);
  const text = "  मुझे website चाहिए 😀\r\n\tNo checkout.\ud800  \n";
  const sent = await client("POST", records, { kind: "request", text });
  assert.deepEqual(
    [sent.status, sent.body.createdBy, sent.body.status, sent.body.title],
    [201, "client", "pending", "Client request"],
  );
  assert.equal(
    (await developer("GET", records + "/1")).body.content.text,
    text,
  );
  // It waits for the developer and does not disturb a save in progress.
  assert.deepEqual(await counts(owner, at), {
    pending: 0,
    inbox: 1,
    version: 1,
  });
  assert.equal(
    (await client("PATCH", records + "/1", { status: "handled" })).status,
    403,
  );
  const done = await developer("PATCH", records + "/1", { status: "handled" });
  assert.deepEqual([done.status, done.body.status], [200, "handled"]);
  assert.equal((await counts(owner, at)).inbox, 0);
  const again = await owner("PATCH", records + "/1", { status: "handled" });
  assert.deepEqual([again.status, again.body.status], [409, "handled"]);
  assert.equal(
    (await stranger("POST", records, { kind: "request", text })).status,
    404,
  );
});

test("only clients send requests and only the sender takes one back", async (t) => {
  const { records, owner, developer, client, second } = await serve(t);
  const body = { kind: "request", text: "Add a blog" };
  for (const user of [owner, developer])
    assert.equal((await user("POST", records, body)).status, 403);
  for (const kind of ["scope", "assumption", "delivery", "questions"])
    assert.equal(
      (await client("POST", records, { kind, title: "x", version: 1 })).status,
      403,
      kind,
    );
  await client("POST", records, body);
  const back = { status: "withdrawn" };
  for (const user of [owner, developer, second])
    assert.equal((await user("PATCH", records + "/1", back)).status, 403);
  assert.equal((await client("PATCH", records + "/1", back)).status, 200);
  assert.equal(
    (await developer("PATCH", records + "/1", { status: "handled" })).status,
    409,
  );
});

test("empty, oversized and piled-up requests are refused", async (t) => {
  const { records, client, developer } = await serve(t);
  const send = (text: unknown, extra = {}) =>
    client("POST", records, { kind: "request", text, ...extra });
  for (const text of ["", " \n\t", undefined, 5, "x".repeat(24001)])
    assert.equal((await send(text)).status, 400);
  assert.equal((await send("ok", { file: "data" })).status, 400);
  assert.equal((await send("x".repeat(24000))).status, 201);
  for (let i = 0; i < 19; i++) assert.equal((await send("More")).status, 201);
  assert.equal((await send("One too many")).status, 409);
  await developer("PATCH", records + "/1", { status: "handled" });
  assert.equal((await send("Room again")).status, 201);
});

test("answers go from the client into the brief with their own evidence", async (t) => {
  const { at, records, owner, developer, client } = await serve(
    t,
    ":memory:",
    analysed(request),
  );
  const sent = await developer("POST", records, {
    kind: "questions",
    version: 1,
  });
  assert.equal(sent.status, 201);
  const { questions } = (await client("GET", records + "/1")).body.content as {
    questions: Ask[];
  };
  assert.deepEqual(
    questions,
    JSON.parse(JSON.stringify(asks(analyse(request).questions))),
  );
  assert.equal((await counts(client, at)).pending, 1);
  const ask = (q: RegExp) => questions.find((a) => q.test(a.question))!.id;
  const answers = {
    [ask(/buy online/)]: "Buy online",
    [ask(/delivery date/)]: "12 March 2027",
    [ask(/Which pages/)]: "  ",
  };
  const answer = { status: "answered", answers };
  for (const user of [owner, developer])
    assert.equal((await user("PATCH", records + "/1", answer)).status, 403);
  const early = await owner("PATCH", records + "/1", { status: "handled" });
  assert.deepEqual([early.status, early.body.status], [409, "pending"]);
  const saved = await client("PATCH", records + "/1", answer);
  assert.deepEqual([saved.status, saved.body.status], [200, "answered"]);
  assert.deepEqual(await counts(owner, at), {
    pending: 0,
    inbox: 1,
    version: 1,
  });
  // Final, so a developer never adds answers that then change.
  assert.equal((await client("PATCH", records + "/1", answer)).status, 409);

  const { reply } = (await owner("GET", records + "/1")).body;
  assert.equal(Object.keys(reply.answers).length, 2);
  const { state } = (await owner("GET", at)).body;
  const fit = matchAnswers(questions, reply.answers, state.result.claims);
  assert.deepEqual(fit.left, []);
  const result = applyAnswers(
    state.result,
    state.result.claims,
    fit.list,
    fit.answers,
  );
  const confirmed = result.claims.filter((c) => c.status === "Confirmed");
  assert.ok(
    confirmed.some((c) => c.evidence.some((e) => e.quote === "12 March 2027")),
  );
  assert.equal(
    (await owner("PATCH", at, { version: 1, state: { ...state, result } }))
      .status,
    200,
  );
  const done = await owner("PATCH", records + "/1", { status: "handled" });
  assert.equal(done.body.status, "handled");
  // Handling keeps the client's answers, name and time.
  assert.equal(done.body.decidedBy, saved.body.decidedBy);
  assert.ok(done.body.decidedBy);
  assert.equal(done.body.decidedAt, saved.body.decidedAt);
  assert.deepEqual((await client("GET", records + "/1")).body.reply, reply);
  assert.equal((await counts(owner, at)).inbox, 0);
});

test("questions come from the current analysis and include flagged findings", async (t) => {
  const first = analyse("Build a gallery.");
  const flagged = first.claims.find((c) => c.status === "Confirmed")!;
  const { at, records, owner } = await serve(
    t,
    ":memory:",
    analysed("Build a gallery.", { flagged: [flagged.id] }),
  );
  const ask = (extra: object) =>
    owner("POST", records, { kind: "questions", version: 1, ...extra });
  assert.equal((await ask({ version: 2 })).status, 409);
  assert.equal((await ask({ ids: ["R99"] })).status, 400);
  assert.equal((await ask({ ids: [] })).status, 400);
  assert.equal((await ask({ ids: [flagged.id] })).status, 201);
  const [only] = (await owner("GET", records + "/1")).body.content.questions;
  assert.equal(only.question, "Can you confirm “" + flagged.value + "”?");
  // A new set replaces one the client has not answered.
  assert.equal((await ask({})).status, 201);
  assert.equal((await owner("GET", records + "/1")).body.status, "superseded");
  assert.ok(
    (await owner("GET", records + "/2")).body.content.questions.length <= 5,
  );
  // A changed request has no current analysis to ask about.
  await owner("PATCH", at, {
    version: 1,
    state: { ...analysed("Build a gallery."), source: "Build a shop." },
  });
  assert.equal((await ask({ version: 2 })).status, 409);
  await owner("PATCH", at, {
    version: 2,
    state: { source: "x", sourceRevision: 2 },
  });
  assert.equal((await ask({ version: 3 })).status, 409);
});

test("only sensible answers and transitions are accepted", async (t) => {
  const { records, owner, client, second } = await serve(
    t,
    ":memory:",
    analysed(request),
  );
  await owner("POST", records, { kind: "questions", version: 1 });
  await owner("POST", records, { kind: "scope", title: "Scope", version: 1 });
  const [{ id }] = (await client("GET", records + "/1")).body.content
    .questions as Ask[];
  for (const answers of [
    {},
    { [id]: " " },
    { nope: "Yes" },
    { [id]: "Yes", nope: "Yes" },
    { [id]: 5 },
    { [id]: "x".repeat(5001) },
  ])
    assert.equal(
      (await client("PATCH", records + "/1", { status: "answered", answers }))
        .status,
      400,
    );
  for (const [number, body] of [
    [1, { status: "approved" }],
    [2, { status: "answered", answers: { [id]: "Yes" } }],
    [2, { status: "handled" }],
    [1, { status: "pending" }],
  ] as const)
    for (const user of [client, owner])
      assert.equal(
        (await user("PATCH", records + "/" + number, body)).status,
        400,
      );
  assert.equal(
    (await client("PATCH", records + "/9", { status: "approved" })).status,
    404,
  );
  // Two clients answering at once cannot both count.
  const both = await Promise.all(
    [client, second].map((user) =>
      user("PATCH", records + "/1", {
        status: "answered",
        answers: { [id]: "Yes" },
      }),
    ),
  );
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
});

test("an earlier answer never settles a renumbered finding", () => {
  const before = analyse(request);
  const sent = asks(before.questions);
  const sales = sent.find((a) => /buy online/.test(a.question))!;
  const after = analyse("No blog. No chat. " + request + " Budget $900.");
  // The old id now belongs to something else.
  assert.notEqual(
    after.claims.find((c) => c.id === sales.id)?.question,
    sales.question,
  );
  const fit = matchAnswers(sent, { [sales.id]: "Browse only" }, after.claims);
  const [target] = Object.keys(fit.answers);
  assert.equal(
    after.claims.find((c) => c.id === target)!.question,
    sales.question,
  );
  const budget = sent.concat({
    id: "R77",
    category: "Budget",
    question: "What budget range is approved?",
    affects: [],
  });
  const gone = matchAnswers(budget, { R77: "$2000" }, after.claims);
  assert.deepEqual([gone.answers, gone.left.map((a) => a.id)], [{}, ["R77"]]);
});

test("requests and answers are encrypted and go with the project", async (t) => {
  const path = join(root, "secret.db");
  const { at, stop, records, owner, client } = await serve(
    t,
    path,
    analysed(request),
  );
  await client("POST", records, { kind: "request", text: "Zanzibar request" });
  await owner("POST", records, {
    kind: "questions",
    version: 1,
    note: "Zanzibar note",
  });
  const [{ id }] = (await client("GET", records + "/2")).body.content.questions;
  await client("PATCH", records + "/2", {
    status: "answered",
    answers: { [id]: "Zanzibar answer" },
  });
  await stop();
  assert.ok(!readFileSync(path).includes("Zanzibar"));
  const store = openStore(path, key);
  assert.equal(store.record(at.slice(1), 1)?.content.text, "Zanzibar request");
  store.close();
});

test("a database from before client requests keeps its records", () => {
  const path = join(root, "older.db");
  const store = openStore(path, key);
  const { id } = store.create("w", { name: "Shop" });
  store.submit(
    id,
    { kind: "scope", title: "Agreed", content: "{}" },
    "owner",
    null,
  );
  store.decide(id, 1, "pending", "approved", '{"comment":"Yes"}', "w");
  store.submit(
    id,
    { kind: "delivery", title: "Home", content: "{}" },
    "owner",
    null,
  );
  const expected = [store.records(id), store.record(id, 1)];
  store.close();
  // Put the records table back to schema version 4.
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE old (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      number INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('scope', 'assumption', 'delivery')),
      title BLOB NOT NULL, content BLOB NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN
        ('pending', 'approved', 'rejected', 'withdrawn', 'superseded')),
      reply BLOB, created_by TEXT NOT NULL, created_at TEXT NOT NULL,
      decided_by TEXT, decided_at TEXT, PRIMARY KEY (project_id, number)
    ) STRICT;
    INSERT INTO old SELECT project_id, number, kind, title, content, status,
      reply, created_by, created_at, decided_by, decided_at FROM records;
    DROP TABLE records;
    ALTER TABLE old RENAME TO records;
    PRAGMA user_version = 4;`);
  db.close();
  const upgraded = openStore(path, key);
  assert.deepEqual([upgraded.records(id), upgraded.record(id, 1)], expected);
  upgraded.submit(
    id,
    { kind: "request", title: "New", content: "{}" },
    "client",
    null,
  );
  assert.equal(upgraded.records(id)[0].number, 3);
  assert.ok(upgraded.remove("w", id));
  assert.deepEqual(upgraded.records(id), []);
  upgraded.close();
});
