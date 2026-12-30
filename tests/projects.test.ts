import assert from "node:assert/strict";
import { once } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";
import { after, test, type TestContext } from "node:test";
import express from "express";
import JSZip from "jszip";
import { projectRoutes } from "../projects";
import { scan, ScanError } from "../scans";
import { openStore } from "../store";
import { databaseKey } from "../vault";
import { applyAnswers, asks } from "../src/answers";
import { analyse } from "../src/pipeline";
import { compare, preview, replayFindings } from "../src/replay";
import { sample, type Result } from "../src/types";

const key = () => Buffer.alloc(32, 7);
const missing = "00000000-0000-4000-8000-000000000000";
// Removed once every server is closed. Windows cannot delete an open database.
const root = mkdtempSync(join(tmpdir(), "briefready-"));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
let files = 0;
const databasePath = () => join(root, "nested-" + ++files, "projects.db");
async function serve(
  t: TestContext,
  path = ":memory:",
  limit?: number,
  run?: typeof scan,
) {
  const store = openStore(path, key);
  const server = express()
    .use("/api/projects", projectRoutes(store, limit, run))
    .listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  let open = true;
  const stop = async () => {
    if (!open) return;
    open = false;
    await new Promise((done) => {
      server.close(done);
      server.closeAllConnections();
    });
    store.close();
  };
  t.after(stop);
  const { port } = server.address() as AddressInfo;
  const url = "http://127.0.0.1:" + port + "/api/projects";
  // Each browser keeps its own cookie.
  function browser(cookie = "") {
    const call = async (method: string, path = "", body?: unknown) => {
      const res = await fetch(url + path, {
        method,
        headers: {
          ...(cookie && { cookie }),
          ...(body !== undefined && {
            "Content-Type": Buffer.isBuffer(body)
              ? "application/zip"
              : "application/json",
          }),
        },
        body:
          typeof body === "string" || Buffer.isBuffer(body)
            ? (body as BodyInit)
            : JSON.stringify(body),
      });
      cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      const text = await res.text();
      return {
        status: res.status,
        headers: res.headers,
        body:
          text.startsWith("{") || text.startsWith("[")
            ? JSON.parse(text)
            : text,
      };
    };
    return { call, cookie: () => cookie };
  }
  return { browser, store, stop };
}
function state(source = sample, extra = {}) {
  return {
    source,
    sourceRevision: 3,
    result: { ...analyse(source), sourceRevision: 3 } as Result,
    ...extra,
  };
}

test("a saved project survives a server restart exactly", async (t) => {
  const path = databasePath();
  const first = await serve(t, path);
  const user = first.browser();
  assert.deepEqual((await user.call("GET")).body, []);
  const source = "Build a gallery 😀 for my café. No checkout. फोटो मैं दूँगा.";
  const full = state(source, {
    origin: [
      {
        name: "note.m4a",
        kind: "audio/mp4",
        segments: [{ location: null, text: source, channel: "speech" }],
      },
    ],
    flagged: ["c1"],
    checked: ["c2"],
    edits: { Overview: "My wording" },
    drafts: { Budget: { choice: "Defer", comment: "Ask again" } },
    followup: "Also add chat",
  });
  const made = await user.call("POST", "", { name: "  Café  ", state: full });
  assert.equal(made.status, 201);
  assert.equal(made.body.name, "Café");
  assert.equal(made.body.version, 1);
  await first.stop();

  const again = (await serve(t, path)).browser(user.cookie());
  const { body } = await again.call("GET", "/" + made.body.id);
  assert.deepEqual(body.state, {
    ...JSON.parse(JSON.stringify(full)),
    skipped: [],
    fresh: [],
    past: [],
  });
  const [listed] = (await again.call("GET")).body;
  assert.deepEqual(listed, made.body);
  assert.ok(!("state" in listed));
});

test("another browser cannot see, change, link or delete a project", async (t) => {
  const { browser } = await serve(t);
  const [owner, other] = [browser(), browser()];
  await Promise.all([owner.call("GET"), other.call("GET")]);
  assert.notEqual(owner.cookie(), other.cookie());
  const { id } = (await owner.call("POST", "", { name: "Private" })).body;
  assert.deepEqual((await other.call("GET")).body, []);
  for (const [method, path, body] of [
    ["GET", "/" + id, undefined],
    ["PATCH", "/" + id, { version: 1, name: "Taken" }],
    ["DELETE", "/" + id, undefined],
    ["POST", "", { name: "Child", parentId: id }],
  ] as const)
    assert.equal((await other.call(method, path, body)).status, 404, method);
  assert.equal((await owner.call("GET", "/" + id)).body.name, "Private");
});

test("the workspace cookie is private and stored only as a hash", async (t) => {
  const path = databasePath();
  const { browser, stop } = await serve(t, path);
  const user = browser();
  const cookie = (await user.call("GET")).headers.get("set-cookie")!;
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\/api\/projects/);
  await user.call("POST", "", { name: "One" });
  await stop();
  const token = user.cookie().split("=")[1];
  assert.equal(token.length, 43);
  assert.ok(!readFileSync(path).includes(token));
});

test("saving without an established cookie fails instead of losing work", async (t) => {
  const { browser } = await serve(t);
  const user = browser();
  assert.equal((await user.call("POST", "", { name: "Lost" })).status, 400);
  assert.equal((await user.call("POST", "", { name: "Kept" })).status, 201);
  assert.equal(
    (
      await browser("briefready_workspace=short").call("POST", "", {
        name: "x",
      })
    ).status,
    400,
  );
});

test("a stale tab cannot overwrite a newer save", async (t) => {
  const { browser } = await serve(t);
  const user = browser();
  await user.call("GET");
  const { id } = (await user.call("POST", "", { name: "Site" })).body;
  const saves = await Promise.all(
    ["First", "Second"].map((name) =>
      user.call("PATCH", "/" + id, { version: 1, name }),
    ),
  );
  assert.deepEqual(saves.map((s) => s.status).sort(), [200, 409]);
  assert.equal(saves.find((s) => s.status === 409)!.body.version, 2);
  const kept = saves.find((s) => s.status === 200)!.body.name;
  assert.equal((await user.call("GET", "/" + id)).body.name, kept);
});

test("renaming keeps the saved work and its unresolved count", async (t) => {
  const { browser } = await serve(t);
  const user = browser();
  await user.call("GET");
  const made = (await user.call("POST", "", { name: "A", state: state() }))
    .body;
  assert.ok(made.openCount > 0);
  const renamed = (
    await user.call("PATCH", "/" + made.id, { version: 1, name: "B" })
  ).body;
  assert.equal(renamed.openCount, made.openCount);
  assert.equal(
    (await user.call("GET", "/" + made.id)).body.state.source,
    sample,
  );
});

test("the unresolved count follows flags and clears when the request changes", async (t) => {
  const { browser } = await serve(t);
  const user = browser();
  await user.call("GET");
  const base = state();
  const { id, openCount } = (
    await user.call("POST", "", { name: "A", state: base })
  ).body;
  const open = base.result.claims.filter((c) => c.status !== "Confirmed");
  assert.equal(openCount, open.length);
  const sure = base.result.claims.find((c) => c.status === "Confirmed")!;
  const patch = async (version: number, next: unknown) =>
    (await user.call("PATCH", "/" + id, { version, state: next })).body;
  assert.equal(
    (await patch(1, { ...base, flagged: [sure.id, open[0].id] })).openCount,
    open.length + 1,
  );
  assert.equal(
    (await patch(2, { ...base, source: sample + " And a blog." })).openCount,
    null,
  );
  assert.equal(
    (await patch(3, { ...base, sourceRevision: 4 })).openCount,
    null,
  );
});

test("answered requests save with evidence from the answers and undo history", async (t) => {
  const { browser } = await serve(t);
  const user = browser();
  await user.call("GET");
  const before = state();
  const list = asks(before.result.questions);
  const result = applyAnswers(before.result, before.result.claims, list, {
    [list[0].id]: "Clean and minimal 😀",
  });
  assert.notEqual(result.source, sample);
  const made = await user.call("POST", "", {
    name: "Answered",
    state: {
      ...before,
      result,
      past: [{ result: before.result, flagged: [], edits: {} }],
    },
  });
  assert.equal(made.status, 201);
  assert.equal(typeof made.body.openCount, "number");
});

test("altered evidence, unknown fields and files are refused without echoing text", async (t) => {
  const { browser } = await serve(t);
  const user = browser();
  await user.call("GET");
  const good = state();
  const alter = (change: (claims: any[]) => void) => {
    const next = structuredClone(good);
    change(next.result.claims);
    return next;
  };
  const sure = (claims: any[]) => claims.find((c) => c.status === "Confirmed");
  const gap = (claims: any[]) => claims.find((c) => c.status === "Missing");
  const cases: [string, unknown][] = [
    ["quote", alter((c) => (sure(c).evidence[0].quote = "SECRET"))],
    ["offset", alter((c) => sure(c).evidence[0].start++)],
    ["wide span", alter((c) => (sure(c).evidence[0].end = 9e15))],
    ["no evidence", alter((c) => (sure(c).evidence = []))],
    ["invented", alter((c) => (gap(c).evidence = sure(c).evidence))],
    ["status", alter((c) => (sure(c).status = "SECRET"))],
    ["file bytes", { ...good, file: "SECRET" }],
    ["no source", { sourceRevision: 1 }],
  ];
  for (const [label, bad] of cases) {
    const res = await user.call("POST", "", { name: "Bad", state: bad });
    assert.equal(res.status, 400, label);
    assert.doesNotMatch(JSON.stringify(res.body), /SECRET/, label);
  }
  for (const body of [{}, { name: " " }, { name: "x".repeat(61) }, "{", "[]"])
    assert.equal((await user.call("POST", "", body)).status, 400);
  assert.deepEqual((await user.call("GET")).body, []);
});

test("oversized saves and hostile evidence are answered quickly", async (t) => {
  const { browser } = await serve(t);
  const user = browser();
  await user.call("GET");
  const huge = await user.call("POST", "", {
    name: "Big",
    state: { source: "x".repeat(4.1 * 1024 * 1024), sourceRevision: 0 },
  });
  assert.equal(huge.status, 413);
  assert.match(huge.body.error, /limit is 4 MB/);
  const source = "x".repeat(1_000_000);
  const next = { ...state(), source };
  const evidence = Array(40_000).fill({ quote: "x", start: 0, end: 1 });
  evidence.push({ quote: "y", start: 0, end: 1_000_000 });
  next.result = {
    ...next.result,
    source,
    claims: [{ ...analyse(sample).claims[0], status: "Confirmed", evidence }],
    questions: [],
  };
  const began = performance.now();
  assert.equal(
    (await user.call("POST", "", { name: "Slow", state: next })).status,
    400,
  );
  assert.ok(performance.now() - began < 5000);
});

test("client text and project names are never readable in the database file", async (t) => {
  const path = databasePath();
  const { browser, stop } = await serve(t, path);
  const user = browser();
  await user.call("GET");
  const secret = "Zanzibar wedding shop. ";
  const text = secret.repeat(2000);
  const { body } = await user.call("POST", "", {
    name: "Zanzibar",
    state: { source: text, sourceRevision: 0 },
  });
  await user.call("PATCH", "/" + body.id, {
    version: 1,
    state: { source: text + "More for Zanzibar.", sourceRevision: 1 },
  });
  const read = await user.call("GET", "/" + body.id);
  assert.equal(read.body.name, "Zanzibar");
  assert.ok(read.body.state.source.endsWith("More for Zanzibar."));
  await stop();
  const file = readFileSync(path);
  for (const word of ["Zanzibar", "wedding", "sourceRevision"])
    assert.ok(!file.includes(word), word);
});

test("encrypted values cannot be altered or moved to another project", async (t) => {
  const path = databasePath();
  const { browser } = await serve(t, path);
  const user = browser();
  await user.call("GET");
  const make = async (name: string) =>
    (
      await user.call("POST", "", {
        name,
        state: { source: name, sourceRevision: 0 },
      })
    ).body.id;
  const [a, b] = [await make("One"), await make("Two")];
  t.mock.method(console, "error", () => {});
  const db = new DatabaseSync(path);
  t.after(() => db.close());
  db.prepare(
    "UPDATE projects SET state = (SELECT state FROM projects WHERE id = ?) WHERE id = ?",
  ).run(a, b);
  assert.equal((await user.call("GET", "/" + b)).status, 500);
  assert.equal((await user.call("GET", "/" + a)).body.state.source, "One");
  const row = db.prepare("SELECT state FROM projects WHERE id = ?").get(a)!;
  const bytes = Buffer.from(row.state as Uint8Array);
  bytes[bytes.length - 1] ^= 1;
  db.prepare("UPDATE projects SET state = ? WHERE id = ?").run(bytes, a);
  assert.equal((await user.call("GET", "/" + a)).status, 500);
});

test("a missing, wrong or malformed key stops the server without harming data", () => {
  const path = databasePath();
  const file = join(root, "keys-" + files, "database.key");
  const first = openStore(path, databaseKey(undefined, file));
  const { id } = first.create("w", { name: "Kept" });
  first.close();
  const saved = readFileSync(file, "utf8");
  assert.equal(Buffer.from(saved, "base64").length, 32);

  rmSync(file);
  assert.throws(
    () => openStore(path, databaseKey(undefined, file)),
    /key is missing/,
  );
  assert.ok(!existsSync(file), "never replaces a lost key");
  assert.throws(() => openStore(path, key), /does not match/);
  assert.throws(
    () => openStore(path, databaseKey("short", file)),
    /DATABASE_KEY must hold 32/,
  );
  writeFileSync(file, saved);
  for (const source of [
    databaseKey(undefined, file),
    databaseKey(saved, "unused.key"),
  ]) {
    const again = openStore(path, source);
    assert.equal(again.get("w", id)!.name, "Kept");
    again.close();
  }
});

test("deleting a project keeps its linked cycles", async (t) => {
  const { browser } = await serve(t);
  const user = browser();
  await user.call("GET");
  const parent = (await user.call("POST", "", { name: "Parent" })).body;
  const child = (
    await user.call("POST", "", { name: "Child", parentId: parent.id })
  ).body;
  assert.equal(child.parentId, parent.id);
  assert.equal((await user.call("DELETE", "/" + parent.id)).status, 204);
  assert.equal((await user.call("DELETE", "/" + parent.id)).status, 404);
  const [left, ...rest] = (await user.call("GET")).body;
  assert.equal(rest.length, 0);
  assert.equal(left.id, child.id);
  assert.equal(left.parentId, null);
});

test("storage failures return an error and never log client text", async (t) => {
  const { browser, store } = await serve(t);
  const user = browser();
  await user.call("GET");
  const log = t.mock.method(console, "error", () => {});
  store.create = () => {
    throw Object.assign(Error("SECRET client text"), { code: "ERR_SQLITE" });
  };
  const res = await user.call("POST", "", { name: "Broken" });
  assert.equal(res.status, 500);
  const logged = JSON.stringify(log.mock.calls.map((c) => c.arguments));
  assert.match(logged, /ERR_SQLITE/);
  assert.doesNotMatch(logged + JSON.stringify(res.body), /SECRET/);
});

test("project requests are rate limited", async (t) => {
  const { browser } = await serve(t, ":memory:", 2);
  const user = browser();
  const codes = [];
  for (let i = 0; i < 3; i++)
    codes.push((await user.call("GET", "/" + missing)).status);
  assert.deepEqual(codes, [404, 404, 429]);
});

test("a save waits while another server holds the database", async (t) => {
  const path = databasePath();
  const store = openStore(path, key);
  t.after(() => store.close());
  const holder = new Worker(
    `const { workerData, parentPort } = require("node:worker_threads");
     const { DatabaseSync } = require("node:sqlite");
     const db = new DatabaseSync(workerData);
     db.exec("BEGIN IMMEDIATE");
     parentPort.postMessage("held");
     Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
     db.exec("ROLLBACK");
     db.close();`,
    { eval: true, workerData: path },
  );
  const released = once(holder, "exit");
  await once(holder, "message");
  assert.equal(store.create("w", { name: "Waited" }).name, "Waited");
  await released;
});

test("a database from a newer version is left untouched", () => {
  const path = databasePath();
  openStore(path, key).close();
  const db = new DatabaseSync(path);
  db.exec("PRAGMA user_version = 99");
  db.close();
  assert.throws(() => openStore(path, key), /newer version/);
  const after = new DatabaseSync(path);
  assert.equal(after.prepare("PRAGMA user_version").get()!.user_version, 99);
  after.close();
});

type Browser = Awaited<ReturnType<typeof serve>>["browser"];
// An owner's project with one invited browser for each role.
async function team(browser: Browser) {
  const [owner, developer, client, stranger] = Array.from({ length: 4 }, () =>
    browser(),
  );
  for (const user of [owner, developer, client, stranger])
    await user.call("GET");
  const { id } = (
    await owner.call("POST", "", { name: "Shop", state: state() })
  ).body;
  for (const [user, role] of [
    [developer, "developer"],
    [client, "client"],
  ] as const) {
    const { token } = (
      await owner.call("POST", "/" + id + "/invites", { role })
    ).body;
    const joined = await user.call("POST", "/join", { token });
    assert.deepEqual([joined.status, joined.body], [201, { id, role }]);
  }
  return { id, at: "/" + id, owner, developer, client, stranger };
}

test("each role can do only what it is allowed to", async (t) => {
  const { browser } = await serve(t);
  const { at, ...users } = await team(browser);
  const calls = [
    ["GET", at, undefined, [200, 200, 200, 404]],
    ["PATCH", at, { version: 99, name: "x" }, [409, 409, 403, 404]],
    ["GET", at + "/people", undefined, [200, 403, 403, 404]],
    ["POST", at + "/invites", { role: "client" }, [201, 403, 403, 404]],
    ["DELETE", at + "/invites", undefined, [204, 403, 403, 404]],
    ["DELETE", at + "/members/none", undefined, [404, 403, 403, 404]],
    ["DELETE", at, undefined, [204, 403, 403, 404]],
  ] as const;
  const order = [users.developer, users.client, users.stranger, users.owner];
  for (const [method, path, body, [owner, ...rest]] of calls)
    for (const [i, user] of order.entries())
      assert.equal(
        (await user.call(method, path, body)).status,
        [...rest, owner][i],
        method + " " + path + " " + i,
      );
});

test("a client sees the shared project but never the working draft", async (t) => {
  const { browser } = await serve(t);
  const { at, id, developer, client, stranger } = await team(browser);
  const seen = (await client.call("GET", at)).body;
  assert.equal(seen.role, "client");
  assert.ok(!("state" in seen));
  assert.equal((await developer.call("GET", at)).body.state.source, sample);
  const [listed] = (await client.call("GET")).body;
  assert.deepEqual([listed.id, listed.role], [id, "client"]);
  assert.deepEqual((await stranger.call("GET")).body, []);
  assert.equal(
    (await client.call("POST", "", { name: "Cycle", parentId: id })).status,
    404,
  );
  assert.equal(
    (await developer.call("POST", "", { name: "Cycle", parentId: id })).status,
    201,
  );
});

test("an invitation works once, expires and can be revoked", async (t) => {
  const { browser, store } = await serve(t);
  const { at, id, owner, client, stranger } = await team(browser);
  const link = async () =>
    (await owner.call("POST", at + "/invites", { role: "client" })).body.token;
  const join = async (user: typeof owner, token: string) =>
    (await user.call("POST", "/join", { token })).status;
  const token = await link();
  // People with access cannot use up a link or change their own role.
  assert.equal(await join(owner, token), 409);
  assert.equal(await join(client, token), 409);
  assert.equal(await join(stranger, token), 201);
  const late = browser();
  await late.call("GET");
  assert.equal(await join(late, token), 404);
  const revoked = await link();
  await owner.call("DELETE", at + "/invites");
  assert.equal(await join(late, revoked), 404);
  assert.equal(await join(late, store.invite(id, "client", -1).token), 404);
  assert.equal(await join(late, "guess"), 400);
  assert.equal(
    (await owner.call("POST", at + "/invites", { role: "owner" })).status,
    400,
  );
});

test("removing a member ends their access at once", async (t) => {
  const { browser } = await serve(t);
  const { at, owner, client, developer } = await team(browser);
  const { members, invites } = (await owner.call("GET", at + "/people")).body;
  assert.deepEqual(invites, []);
  assert.deepEqual(
    members.map((m: { role: string }) => m.role),
    ["developer", "client"],
  );
  assert.equal(
    (await owner.call("DELETE", at + "/members/" + members[1].id)).status,
    204,
  );
  assert.equal((await client.call("GET", at)).status, 404);
  assert.equal((await developer.call("GET", at)).status, 200);
});

test("two people cannot both use one invitation", async (t) => {
  const { browser } = await serve(t);
  const { at, owner } = await team(browser);
  const { token } = (
    await owner.call("POST", at + "/invites", { role: "client" })
  ).body;
  const people = Array.from({ length: 6 }, () => browser());
  await Promise.all(people.map((p) => p.call("GET")));
  const results = await Promise.all(
    people.map((p) => p.call("POST", "/join", { token })),
  );
  assert.equal(results.filter((r) => r.status === 201).length, 1);
});

test("invitation tokens are not stored in the database", async (t) => {
  const path = databasePath();
  const { browser, stop } = await serve(t, path);
  const { at, owner } = await team(browser);
  const { token } = (
    await owner.call("POST", at + "/invites", { role: "client" })
  ).body;
  await stop();
  assert.ok(!readFileSync(path).includes(token));
});

test("only the client's decision changes the approved scope", async (t) => {
  const path = databasePath();
  const first = await serve(t, path);
  const { at, owner, developer, client } = await team(first.browser);
  const send = async (version: number, title: string) =>
    await developer.call("POST", at + "/records", {
      kind: "scope",
      title,
      version,
    });
  const decide = (user: typeof owner, number: number, body: object) =>
    user.call("PATCH", at + "/records/" + number, body);
  const approved = async () =>
    (await client.call("GET", at)).body.approvedScope;

  const sent = await send(1, "First");
  assert.equal(sent.status, 201);
  assert.deepEqual(
    [sent.body.number, sent.body.status, sent.body.createdBy],
    [1, "pending", "developer"],
  );
  for (const user of [owner, developer])
    assert.equal((await decide(user, 1, { status: "approved" })).status, 403);
  assert.equal((await decide(client, 1, { status: "withdrawn" })).status, 403);
  const rejected = await decide(client, 1, {
    status: "rejected",
    comment: "Photos are late",
    notes: { R01: "Make it two pages" },
  });
  assert.equal(rejected.body.status, "rejected");
  assert.equal(await approved(), null);

  await send(1, "Second");
  const yes = (await decide(client, 2, { status: "approved" })).body;
  assert.equal(yes.status, "approved");
  const { members } = (await owner.call("GET", at + "/people")).body;
  assert.equal(
    yes.decidedBy,
    members.find((m: { role: string }) => m.role === "client").id,
  );
  assert.equal(await approved(), 2);

  // Later drafts and requests leave the approved scope alone.
  const before = (await client.call("GET", at + "/records/2")).body;
  const next = "Build a shop with online payments.";
  await owner.call("PATCH", at, { version: 1, state: state(next) });
  await send(2, "Third");
  await send(2, "Fourth");
  assert.equal(await approved(), 2);
  await first.stop();

  const again = await serve(t, path);
  const reader = again.browser(client.cookie());
  assert.deepEqual((await reader.call("GET", at + "/records/2")).body, before);
  assert.equal(before.content.request, sample);
  const list = (await reader.call("GET", at + "/records")).body;
  assert.deepEqual(
    list.map((r: { title: string; status: string }) => [r.title, r.status]),
    [
      ["Fourth", "pending"],
      ["Third", "superseded"],
      ["Second", "approved"],
      ["First", "rejected"],
    ],
  );
  assert.deepEqual((await reader.call("GET", at + "/records/1")).body.reply, {
    comment: "Photos are late",
    notes: { R01: "Make it two pages" },
  });
  assert.equal((await reader.call("GET", at)).body.pending, 1);
});

test("a decision is final and two at once cannot both count", async (t) => {
  const { browser } = await serve(t);
  const { at, owner, client } = await team(browser);
  await owner.call("POST", at + "/records", {
    kind: "scope",
    title: "Scope",
    version: 1,
  });
  const results = await Promise.all(
    ["approved", "rejected"].map((status) =>
      client.call("PATCH", at + "/records/1", { status }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const settled = results.find((r) => r.status === 200)!.body.status;
  const late = await owner.call("PATCH", at + "/records/1", {
    status: "withdrawn",
  });
  assert.deepEqual([late.status, late.body.status], [409, settled]);
});

test("a shared scope freezes the brief and keeps flagged findings open", async (t) => {
  const { browser } = await serve(t);
  const { at, owner, client } = await team(browser);
  const saved = state();
  const sure = saved.result.claims.find((c) => c.category === "Budget")!;
  assert.equal(sure.status, "Confirmed");
  await owner.call("PATCH", at, {
    version: 1,
    state: { ...saved, flagged: [sure.id], edits: { Budget: "About right" } },
  });
  await owner.call("POST", at + "/records", {
    kind: "scope",
    title: "Scope",
    version: 2,
  });
  const { content } = (await client.call("GET", at + "/records/1")).body;
  const shown = content.claims.find((c: { id: string }) => c.id === sure.id);
  assert.equal(shown.status, "Unclear");
  const budget = content.brief.find(
    (b: { title: string }) => b.title === "Budget",
  );
  assert.equal(budget.body, "To be confirmed.");
  assert.ok(content.unresolved.some((u: string) => u.includes(sure.value)));
  assert.deepEqual(content.edits, { Budget: "About right" });
});

test("a scope needs the latest saved version and a current analysis", async (t) => {
  const { browser } = await serve(t);
  const { at, owner } = await team(browser);
  const send = (version: number) =>
    owner.call("POST", at + "/records", {
      kind: "scope",
      title: "Scope",
      version,
    });
  await owner.call("PATCH", at, {
    version: 1,
    state: { ...state(), source: sample + " Edited." },
  });
  const old = await send(1);
  assert.deepEqual([old.status, old.body.version], [409, 2]);
  const stale = await send(2);
  assert.equal(stale.status, 409);
  assert.match(stale.body.error, /Analyse and save/);
  assert.deepEqual((await owner.call("GET", at + "/records")).body, []);
});

test("a Scope Replay revision is checked against both messages", async (t) => {
  const { browser } = await serve(t);
  const { at, owner, client } = await team(browser);
  const base = state().result;
  const source = "Add a size guide 😀. My budget is now ₹30,000.";
  const changes = compare(
    base.claims,
    replayFindings(base.source, source, analyse(source).claims),
  );
  const choices = Object.fromEntries(
    changes.map((c) => [c.next.id, "propose" as const]),
  );
  const { claims } = preview(base.claims, changes, choices);
  const added = claims.filter((c) => c.id.startsWith("F"));
  assert.ok(added.length);
  const send = (followup: object) =>
    owner.call("POST", at + "/records", {
      kind: "scope",
      title: "Revision",
      version: 1,
      followup,
    });
  const forged = structuredClone(claims);
  forged.find((c) => c.id.startsWith("F"))!.evidence[0].quote = "SECRET";
  const refused = await send({ source, claims: forged });
  assert.equal(refused.status, 400);
  assert.doesNotMatch(JSON.stringify(refused.body), /SECRET/);
  assert.equal((await send({ source, claims })).status, 201);
  const { content } = (await client.call("GET", at + "/records/1")).body;
  assert.equal(content.followup, source);
  assert.match(JSON.stringify(content.brief), /30,000/);
});

test("assumptions and deliveries wait for the client", async (t) => {
  const { browser } = await serve(t);
  const { at, owner, client } = await team(browser);
  const send = (body: object) => owner.call("POST", at + "/records", body);
  const evidence = state().result.claims.find(
    (c) => c.evidence.length,
  )!.evidence;
  const assumption = {
    kind: "assumption",
    title: "The client sends every photo",
    note: "Delivery of the files is unclear.",
    recommendation: "Confirm who sends them.",
  };
  assert.equal((await send({ ...assumption, evidence })).status, 201);
  assert.equal(
    (
      await send({
        ...assumption,
        evidence: [{ quote: "no", start: 0, end: 2 }],
      })
    ).status,
    400,
  );
  const delivery = { kind: "delivery", title: "Homepage" };
  assert.equal(
    (await send({ ...delivery, url: "https://example.com/preview" })).status,
    201,
  );
  for (const url of ["javascript:alert(1)", "data:text/html,x", "nope"])
    assert.equal((await send({ ...delivery, url })).status, 400, url);
  await client.call("PATCH", at + "/records/2", {
    status: "approved",
    comment: "Looks good",
  });
  const only = (await client.call("GET", at + "/records?kind=delivery")).body;
  assert.deepEqual(
    only.map((r: { title: string; status: string }) => [r.title, r.status]),
    [["Homepage", "approved"]],
  );
  // Accepting a delivery is not approving a scope.
  assert.equal((await client.call("GET", at)).body.approvedScope, null);
  assert.equal(
    (await owner.call("PATCH", at + "/records/1", { status: "withdrawn" })).body
      .status,
    "withdrawn",
  );
});

test("records follow project access, are encrypted and go with the project", async (t) => {
  const path = databasePath();
  const { browser, stop } = await serve(t, path);
  const { at, owner, client, stranger } = await team(browser);
  const body = {
    kind: "delivery",
    title: "Zanzibar home",
    note: "Zanzibar note",
  };
  assert.equal((await client.call("POST", at + "/records", body)).status, 403);
  assert.equal((await owner.call("POST", at + "/records", body)).status, 201);
  await client.call("PATCH", at + "/records/1", {
    status: "rejected",
    comment: "Zanzibar reply",
  });
  for (const [method, path, sent] of [
    ["GET", at + "/records", undefined],
    ["GET", at + "/records/1", undefined],
    ["POST", at + "/records", body],
    ["PATCH", at + "/records/1", { status: "approved" }],
  ] as const)
    assert.equal((await stranger.call(method, path, sent)).status, 404);
  for (const number of ["9", "x", "1.5"])
    assert.equal(
      (await owner.call("GET", at + "/records/" + number)).status,
      404,
    );
  assert.equal((await owner.call("DELETE", at)).status, 204);
  await stop();
  assert.ok(!readFileSync(path).includes("Zanzibar"));
  const db = new DatabaseSync(path);
  for (const table of ["records", "members", "invites"])
    assert.equal(db.prepare("SELECT count(*) AS n FROM " + table).get()!.n, 0);
  db.close();
});

async function archive(files: Record<string, string>) {
  const zip = new JSZip();
  for (const [name, text] of Object.entries(files)) zip.file(name, text);
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

test("an uploaded codebase is scanned, saved, compared and kept from the client", async (t) => {
  const path = databasePath();
  const { browser, stop } = await serve(t, path);
  const { at, owner, developer, client, stranger } = await team(browser);
  const before = await archive({
    "src/zanzibar.ts": "app.get('/api/dashboard', show);",
    ".env": "TOKEN=hidden-marker",
  });
  const after = await archive({
    "src/zanzibar.ts":
      "app.get('/api/dashboard', show);\napp.post('/api/login', go);",
    "src/new.ts": "export function Checkout() {}",
  });
  const first = await owner.call("POST", at + "/scans", before);
  assert.equal(first.status, 201, JSON.stringify(first.body).slice(0, 300));
  assert.equal(first.body.context.request, sample);
  assert.equal(first.body.context.review.status, "local");
  assert.doesNotMatch(JSON.stringify(first.body), /hidden-marker/);
  assert.equal(
    (await developer.call("POST", at + "/scans", after)).status,
    201,
  );
  assert.deepEqual(
    (await owner.call("GET", at + "/scans/1")).body,
    first.body.context,
  );
  const list = (await owner.call("GET", at + "/scans")).body;
  assert.deepEqual(
    list.map((s: { number: number; inspectedFiles: number }) => [
      s.number,
      s.inspectedFiles,
    ]),
    [
      [2, 2],
      [1, 1],
    ],
  );
  const impactPath = at + "/scans/1/impact";
  const impactRequest = {
    snapshot: first.body.context.repository.snapshot,
    followup: "Remove dashboard.",
  };
  const impact = await developer.call("POST", impactPath, impactRequest);
  assert.equal(impact.status, 200);
  assert.equal(impact.body.items[0].change.action, "Remove");
  assert.ok(impact.body.items[0].evidence.length);
  assert.equal(
    (await client.call("POST", impactPath, impactRequest)).status,
    403,
  );
  assert.equal(
    (await stranger.call("POST", impactPath, impactRequest)).status,
    404,
  );
  assert.equal(
    (
      await owner.call("POST", impactPath, {
        ...impactRequest,
        snapshot: "0".repeat(64),
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await owner.call("POST", impactPath, {
        ...impactRequest,
        evidence: ["E1"],
      })
    ).status,
    400,
  );
  const changes = await owner.call(
    "GET",
    at + "/scans/compare?before=1&after=2",
  );
  assert.equal(changes.status, 200);
  assert.deepEqual(changes.body.onlyAfter, ["src/new.ts"]);
  for (const [user, status] of [
    [client, 403],
    [stranger, 404],
  ] as const) {
    assert.equal(
      (await user.call("POST", at + "/scans", before)).status,
      status,
    );
    for (const end of ["/scans", "/scans/1", "/scans/compare?before=1&after=2"])
      assert.equal((await user.call("GET", at + end)).status, status);
  }
  // A saved analysis can carry the scan, but not an altered one.
  const saved = state();
  const attach = (context: object, version: number) =>
    owner.call("PATCH", at, {
      version,
      state: {
        ...saved,
        result: { ...saved.result, codebaseContext: context },
      },
    });
  assert.equal((await attach(first.body.context, 1)).status, 200);
  const forged = structuredClone(first.body.context);
  forged.inventory[0].file = "src/other.ts";
  assert.equal((await attach(forged, 2)).status, 400);
  await stop();
  assert.ok(!readFileSync(path).includes("zanzibar"));
});

test("unsafe scan requests are refused with a safe explanation", async (t) => {
  const { browser } = await serve(t);
  const { at, owner } = await team(browser);
  const send = (body: unknown) => owner.call("POST", at + "/scans", body);
  const broken = await send(Buffer.from("SECRET not a zip"));
  assert.equal(broken.status, 422);
  assert.match(broken.body.error, /^Invalid or unsafe ZIP/);
  const escape = await send(await archive({ "../SECRET.ts": "x" }));
  assert.equal(escape.status, 422);
  assert.doesNotMatch(JSON.stringify([broken.body, escape.body]), /SECRET/);
  for (const body of [
    { kind: "local", path: "C:/" },
    { url: "file:///etc/passwd" },
    { url: "http://github.com/a/b" },
    { url: "https://github.com.evil.test/a/b" },
    { url: "https://github.com/a/b", readToken: "x" },
    {},
  ])
    assert.equal((await send(body)).status, 400, JSON.stringify(body));
  const large = await send(Buffer.alloc(16 * 1024 * 1024 + 1));
  assert.equal(large.status, 413);
  assert.match(large.body.error, /16 MB/);
  assert.deepEqual((await owner.call("GET", at + "/scans")).body, []);
});

test("a stuck scan is stopped", async () => {
  await assert.rejects(
    scan(
      {
        input: { kind: "zip", bytes: await archive({ "a.ts": "x" }) },
        request: "",
        claims: [],
        consent: false,
      },
      1,
    ),
    ScanError,
  );
});

test("scans are limited to two at once", async (t) => {
  let finish = () => {};
  const wait = new Promise<void>((done) => (finish = done));
  let started = 0;
  const { browser } = await serve(t, ":memory:", undefined, async () => {
    started++;
    await wait;
    throw new ScanError("Stopped");
  });
  const { at, owner } = await team(browser);
  const url = { url: "https://github.com/a/b" };
  const pending = [1, 2].map(() => owner.call("POST", at + "/scans", url));
  while (started < 2) await new Promise((done) => setTimeout(done, 5));
  assert.equal((await owner.call("POST", at + "/scans", url)).status, 503);
  finish();
  assert.deepEqual(
    (await Promise.all(pending)).map((r) => r.status),
    [422, 422],
  );
  assert.equal((await owner.call("POST", at + "/scans", url)).status, 422);
});

test("a developer removed during a scan does not receive it", async (t) => {
  let finish = () => {};
  let started = () => {};
  const wait = new Promise<void>((done) => (finish = done));
  const running = new Promise<void>((done) => (started = done));
  const { browser } = await serve(t, ":memory:", undefined, async () => {
    started();
    await wait;
    return {} as Awaited<ReturnType<typeof scan>>;
  });
  const { at, owner, developer } = await team(browser);
  const pending = developer.call("POST", at + "/scans", {
    url: "https://github.com/a/b",
  });
  await running;
  const { members } = (await owner.call("GET", at + "/people")).body;
  await owner.call("DELETE", at + "/members/" + members[0].id);
  finish();
  assert.equal((await pending).status, 404);
  assert.deepEqual((await owner.call("GET", at + "/scans")).body, []);
});
