import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test, type TestContext } from "node:test";
import { rotateKey } from "../rotateKey";
import { openStore, sealed, unlocks } from "../store";
import { databaseKey } from "../vault";

const root = mkdtempSync(join(tmpdir(), "briefready-"));
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

// A database with something in every encrypted column, and its key file.
function database() {
  const dir = mkdtempSync(join(root, "db-"));
  const path = join(dir, "projects.db");
  const file = join(dir, "database.key");
  const open = () => openStore(path, databaseKey(undefined, file));
  const store = open();
  const { id } = store.create("w", { name: "Café 😀", state: '{"a":1}' });
  store.create("w", { name: "Empty" });
  store.submit(
    id,
    { kind: "scope", title: "Scope", content: '{"claims":[]}' },
    "owner",
    null,
  );
  store.decide(id, 1, "pending", "approved", '{"comment":"Yes"}', "w");
  store.submit(
    id,
    { kind: "request", title: "Ask", content: '{"text":"Hi"}' },
    "client",
    null,
  );
  store.addScan(id, '{"scan":true}');
  const read = (s = open()) => {
    const all = [
      s.list("w"),
      s.get("w", id),
      s.records(id),
      s.record(id, 1),
      s.record(id, 2),
      s.scans(id),
    ];
    s.close();
    return JSON.stringify(all);
  };
  const before = read(store);
  return {
    dir,
    path,
    file,
    id,
    open,
    read,
    before,
    key: () => Buffer.from(readFileSync(file, "utf8"), "base64"),
    rotate: () => rotateKey(path, file, undefined, undefined),
  };
}

test("a key change keeps every saved value and retires the old key", () => {
  const db = database();
  const old = db.key();
  assert.match(db.rotate(), /Done/);
  assert.equal(db.read(), db.before);
  assert.ok(!db.key().equals(old));
  assert.ok(!unlocks(db.path, old));
  assert.throws(() => openStore(db.path, () => old), /key does not match/);
  // The old key stays for older backups.
  const kept = readdirSync(db.dir).filter((f) => /^old-\d+\.key$/.test(f));
  assert.equal(kept.length, 1);
  assert.ok(
    Buffer.from(readFileSync(join(db.dir, kept[0]), "utf8"), "base64").equals(
      old,
    ),
  );
  assert.ok(!existsSync(join(db.dir, "next.key")));
});

test("every encrypted column takes part in a key change", () => {
  const db = new DatabaseSync(database().path);
  const blobs = db
    .prepare(
      `SELECT t.name || '.' || c.name AS name FROM sqlite_master t
       JOIN pragma_table_info(t.name) c
       WHERE t.type = 'table' AND c.type = 'BLOB'`,
    )
    .all()
    .map((r) => r.name);
  db.close();
  assert.deepEqual(
    blobs.sort(),
    sealed.map(([table, column]) => table + "." + column).sort(),
  );
});

test("an interrupted key change can always be finished", () => {
  for (const point of ["new key written", "data changed", "old key moved"]) {
    const db = database();
    const key = join(db.dir, "saved.key");
    copyFileSync(db.file, key);
    if (point === "new key written")
      writeFileSync(
        join(db.dir, "next.key"),
        Buffer.alloc(32, 9).toString("base64"),
      );
    else {
      db.rotate();
      // Put the files back to how they were before the last step or two.
      renameSync(db.file, join(db.dir, "next.key"));
      if (point === "data changed") copyFileSync(key, db.file);
      assert.throws(db.open, /key/);
    }
    assert.match(db.rotate(), /Done/, point);
    assert.equal(db.read(), db.before, point);
    assert.ok(!existsSync(join(db.dir, "next.key")), point);
  }
});

test("a failed key change leaves the data and its key as they were", () => {
  const db = database();
  const raw = new DatabaseSync(db.path);
  const good = raw.prepare("SELECT content FROM scans").get()!.content;
  raw.exec("UPDATE scans SET content = zeroblob(40)");
  raw.close();
  assert.throws(db.rotate);
  assert.ok(unlocks(db.path, db.key()));
  const repair = new DatabaseSync(db.path);
  repair.prepare("UPDATE scans SET content = ?").run(good as Uint8Array);
  repair.close();
  assert.equal(db.read(), db.before);
  assert.throws(
    () => rotateKey(join(db.dir, "none.db"), db.file, undefined, undefined),
    /no database/,
  );
  assert.ok(!existsSync(join(db.dir, "none.db")));
});

test("a hosted key from the environment can be changed", () => {
  const db = database();
  const old = db.key().toString("base64");
  const next = Buffer.alloc(32, 5).toString("base64");
  assert.throws(
    () => rotateKey(db.path, db.file, old, undefined),
    /NEXT_DATABASE_KEY/,
  );
  assert.throws(() => rotateKey(db.path, db.file, old, "short"), /32 random/);
  for (let i = 0; i < 2; i++) {
    const said = rotateKey(db.path, db.file, old, next);
    assert.ok(!said.includes(next) && !said.includes(old));
  }
  const store = openStore(db.path, databaseKey(next, db.file));
  assert.equal(db.read(store), db.before);
});

test("a server left running cannot write with the old key", () => {
  const db = database();
  const running = db.open();
  db.rotate();
  const changed = { code: "KEY_CHANGED_RESTART_SERVER" };
  assert.throws(() => running.create("w", { name: "Lost" }), changed);
  assert.throws(() => running.addScan(db.id, "{}"), changed);
  assert.throws(
    () =>
      running.submit(
        db.id,
        { kind: "request", title: "x", content: "{}" },
        "client",
        null,
      ),
    changed,
  );
  running.close();
  assert.equal(db.read(), db.before);
});

async function start(t: TestContext, env: Record<string, string>) {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, "close");
  const dir = mkdtempSync(join(root, "server-"));
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "server.ts", "--production"],
    {
      cwd: resolve(import.meta.dirname, ".."),
      env: {
        ...process.env,
        GEMINI_API_KEY: "",
        DATABASE_KEY: Buffer.alloc(32, 7).toString("base64"),
        DATABASE_PATH: join(dir, "projects.db"),
        HOST: "127.0.0.1",
        PORT: String(port),
        ...env,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  t.after(async () => {
    if (child.exitCode !== null) return;
    child.kill();
    await once(child, "exit");
  });
  let log = "";
  child.stderr.on("data", (d) => (log += d));
  await new Promise<void>((ready, fail) => {
    child.stdout.on("data", (d) => String(d).includes("listening") && ready());
    child.once("exit", () => fail(Error("Server stopped: " + log)));
  });
  return (path: string, headers = {}, body?: Buffer<ArrayBuffer>) =>
    fetch("http://127.0.0.1:" + port + path, {
      headers,
      ...(body && { method: "POST", body }),
    });
}

test("behind an HTTPS proxy the cookie is secure and plain HTTP is refused", async (t) => {
  const get = await start(t, { TRUST_PROXY: "1" });
  const visit = (proto: string, ip: string) =>
    get("/api/projects", { "x-forwarded-proto": proto, "x-forwarded-for": ip });
  const safe = await visit("https", "203.0.113.1");
  assert.equal(safe.status, 200);
  assert.match(safe.headers.get("set-cookie")!, /; HttpOnly; Secure;/);
  assert.ok(safe.headers.get("strict-transport-security"));
  assert.equal(safe.headers.get("x-frame-options"), "DENY");
  assert.equal(safe.headers.get("x-content-type-options"), "nosniff");
  const plain = await visit("http", "203.0.113.1");
  assert.equal(plain.status, 403);
  assert.equal(plain.headers.get("set-cookie"), null);
  // Each visitor has their own limit, not one for everyone behind the proxy.
  const left = (r: Response) => Number(r.headers.get("x-ratelimit-remaining"));
  const again = await visit("https", "203.0.113.1");
  const other = await visit("https", "203.0.113.2");
  assert.ok(left(other) > left(again), left(other) + " " + left(again));
});

test("demo password protects both Gemini endpoints and the app", async (t) => {
  const password = "test-password-123456";
  const get = await start(t, { DEMO_PASSWORD: password, TRUST_PROXY: "1" });
  const secure = { "x-forwarded-proto": "https" };
  for (const path of ["/", "/api/config", "/api/analyse", "/api/transcribe"]) {
    const blocked = await get(path, secure);
    assert.equal(blocked.status, 401);
    assert.match(blocked.headers.get("www-authenticate") ?? "", /^Basic /);
  }
  const wrong = Buffer.from("demo:wrong-password-1234").toString("base64");
  assert.equal((await get("/api/config", { ...secure, authorization: `Basic ${wrong}` })).status, 401);
  const auth = Buffer.from(`demo:${password}`).toString("base64");
  assert.equal((await get("/api/config", { ...secure, authorization: `Basic ${auth}` })).status, 200);
  assert.equal((await get("/api/config", { "x-forwarded-proto": "http", authorization: `Basic ${auth}` })).status, 403);
  for (let i = 0; i < 5; i++)
    assert.equal((await get("/api/config", { ...secure, authorization: `Basic ${wrong}` })).status, 401);
  assert.equal((await get("/api/config", { ...secure, authorization: `Basic ${wrong}` })).status, 429);
  assert.equal((await get("/api/config", { ...secure, authorization: `Basic ${auth}` })).status, 200);
});

test("without a proxy setting, forged headers are ignored and errors stay private", async (t) => {
  const get = await start(t, { TRUST_PROXY: "" });
  const forged = await get("/api/projects", { "x-forwarded-proto": "https" });
  assert.equal(forged.status, 200);
  assert.ok(!/Secure/.test(forged.headers.get("set-cookie")!));
  const broken = await (await get("/%")).text();
  assert.ok(!/node_modules|\.ts:|\.js:/.test(broken), broken);
  for (const TRUST_PROXY of ["true", "0", "10.0.0.1"])
    await assert.rejects(start(t, { TRUST_PROXY }), /number of proxies/);
});

test("uploads need consent, have a size limit and only a few run at once", async (t) => {
  // A provider that answers slowly, so that uploads overlap.
  const reply = JSON.stringify({
    candidates: [
      {
        finishReason: "STOP",
        content: {
          parts: [{ text: '[{"location":0,"text":"Hi","speaker":null}]' }],
        },
      },
    ],
  });
  const slow = `globalThis.fetch = () => new Promise((done) => setTimeout(() => done(new Response(${JSON.stringify(reply)})), 1500));`;
  const post = await start(t, {
    GEMINI_API_KEY: "not-a-real-key",
    NODE_OPTIONS: "--import data:text/javascript," + encodeURIComponent(slow),
  });
  const send = (body: Buffer<ArrayBuffer>, headers = {}) =>
    post(
      "/api/transcribe",
      { "content-type": "audio/mpeg", "x-upload-consent": "yes", ...headers },
      body,
    );
  const note = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(100)]);
  assert.equal((await send(note, { "x-upload-consent": "no" })).status, 400);
  const large = await send(Buffer.alloc(12 * 1024 * 1024 + 1));
  assert.equal(large.status, 413);
  assert.match((await large.json()).error, /up to 12 MB/);
  const together = await Promise.all(
    Array.from({ length: 5 }, () => send(note)),
  );
  assert.deepEqual(
    together.map((r) => r.status).sort(),
    [200, 200, 200, 200, 503],
  );
  // The places are free again afterwards.
  assert.equal((await send(note)).status, 200);
});
