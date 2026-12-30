import assert from "node:assert/strict";
import { test } from "node:test";
import { analysed, serve } from "./service";

const request =
  "Build a gallery. Add a contact form. Budget $900. Launch on 1 May 2027.";
type Users = Awaited<ReturnType<typeof serve>>;
type Task = { title: string; state: string; reason: string };
const ready = "Ready for development";
const waiting = "Awaiting approval";
const states = async ({ owner, at }: Users) => {
  const { status, body } = await owner("GET", at + "/readiness");
  assert.equal(status, 200, JSON.stringify(body));
  return Object.fromEntries(
    (body.tasks as Task[]).map((t) => [t.title, t.state]),
  );
};
// Saves a new analysis with the next revision, as the workspace does.
async function save({ owner, at }: Users, source: string, extra = {}) {
  const { version } = (await owner("GET", at)).body;
  const state = analysed(source, extra);
  state.sourceRevision = state.result.sourceRevision = version + 1;
  const saved = await owner("PATCH", at, { version, state });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
}
async function decide(users: Users, status: string) {
  const { owner, client, at, records } = users;
  const { version } = (await owner("GET", at)).body;
  const sent = await owner("POST", records, {
    kind: "scope",
    title: "Scope",
    version,
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  const { number } = sent.body;
  if (status !== "pending")
    await (status === "withdrawn" ? owner : client)(
      "PATCH",
      records + "/" + number,
      { status },
    );
  return number as number;
}

test("a task is ready only after the client approves the scope", async (t) => {
  const users = await serve(t, ":memory:", analysed(request));
  const { at, owner, developer, client, stranger } = users;
  const both = (state: string) => ({
    "Build a gallery": state,
    "Add a contact form": state,
  });
  assert.deepEqual(await states(users), both(waiting));
  for (const status of ["pending", "withdrawn"]) {
    await decide(users, status);
    assert.deepEqual(await states(users), both(waiting), status);
  }
  const number = await decide(users, "approved");
  assert.deepEqual(await states(users), both(ready));
  const { body } = await developer("GET", at + "/readiness");
  assert.equal(body.approvedScope, number);
  assert.match(body.tasks[0].reason, new RegExp("scope " + number + "\\)"));
  assert.equal((await client("GET", at + "/readiness")).status, 403);
  assert.equal((await stranger("GET", at + "/readiness")).status, 404);
  // A browser cannot supply its own answer.
  const { state, version } = (await owner("GET", at)).body;
  state.result.readiness = [{ title: "Fake", state: ready }];
  await owner("PATCH", at, { version, state });
  assert.deepEqual(await states(users), both(ready));
});

test("new work waits without holding up what was approved", async (t) => {
  const users = await serve(t, ":memory:", analysed(request));
  await decide(users, "approved");
  // The new sentence comes first, so every finding gets another number.
  await save(users, "Add a blog. " + request);
  assert.deepEqual(await states(users), {
    "Add a blog": waiting,
    "Build a gallery": ready,
    "Add a contact form": ready,
  });
});

test("an approval ends when the agreed terms or wording change", async (t) => {
  for (const [change, source] of [
    ["budget", request.replace("$900", "$400")],
    ["date", request.replace("1 May", "1 March")],
    ["exclusion", request + " No checkout."],
    ["dropped term", request.replace(" Budget $900.", "")],
  ]) {
    const users = await serve(t, ":memory:", analysed(request));
    await decide(users, "approved");
    await save(users, source);
    for (const [task, state] of Object.entries(await states(users)))
      assert.equal(state, waiting, change + ": " + task);
    // Going back to what was approved, or approving again, restores it.
    if (change === "budget") await save(users, request);
    else await decide(users, "approved");
    for (const state of Object.values(await states(users)))
      assert.equal(state, ready, change);
  }
  const users = await serve(t, ":memory:", analysed(request));
  await decide(users, "approved");
  await save(users, request.replace("contact form", "feedback form"));
  assert.deepEqual(await states(users), {
    "Build a gallery": ready,
    "Add a feedback form": waiting,
  });
});

test("the newest decision counts and a rejection stops work", async (t) => {
  const users = await serve(t, ":memory:", analysed(request));
  await decide(users, "approved");
  await decide(users, "rejected");
  const { body } = await users.owner("GET", users.at + "/readiness");
  for (const task of body.tasks as Task[]) {
    assert.equal(task.state, waiting);
    assert.match(task.reason, /rejected/);
  }
  await decide(users, "approved");
  assert.deepEqual([...new Set(Object.values(await states(users)))], [ready]);
});

test("approval never skips an open question or a flag", async (t) => {
  const store = await serve(
    t,
    ":memory:",
    analysed("Build an online store for candles. Add a contact form."),
  );
  await decide(store, "approved");
  assert.deepEqual(await states(store), {
    "Build an online store for candles": "Blocked by dependency",
    "Add a contact form": ready,
  });
  const { body } = await store.owner("GET", store.at + "/readiness");
  assert.ok(body.dependencies.edges.length);

  const users = await serve(t, ":memory:", analysed(request));
  await decide(users, "approved");
  const { result } = analysed(request);
  const flagged = result.claims.find((c) => /gallery/.test(c.value))!.id;
  await save(users, request, { flagged: [flagged] });
  assert.deepEqual(await states(users), {
    "Build a gallery": "Awaiting clarification",
    "Add a contact form": ready,
  });
});

test("readiness needs a current analysis and refuses to stall", async (t) => {
  const users = await serve(t);
  const { owner, at } = users;
  assert.equal((await owner("GET", at + "/readiness")).status, 409);
  await owner("PATCH", at, {
    version: 1,
    state: { ...analysed(request), source: "Changed" },
  });
  assert.equal((await owner("GET", at + "/readiness")).status, 409);

  const spaces = "a" + " ".repeat(23_000) + "b";
  const claim = (i: number, value: string, quote: string) => ({
    id: "R" + i,
    category: "Feature",
    value,
    status: "Confirmed",
    reason: "",
    evidence: [{ quote, start: 0, end: quote.length }],
  });
  for (const [source, claims] of [
    [
      "x".repeat(1_000_000),
      Array.from({ length: 1900 }, (_, i) => claim(i, "x", "x")),
    ],
    [spaces, Array.from({ length: 80 }, (_, i) => claim(i, spaces, "a"))],
    [spaces, [claim(1, spaces + spaces, "a")]],
  ] as const) {
    const { version } = (await owner("GET", at)).body;
    const result = {
      ...analysed(request).result,
      source,
      request: source,
      claims,
      questions: [],
      sourceRevision: 1,
    };
    const saved = await owner("PATCH", at, {
      version,
      state: { source, sourceRevision: 1, result },
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const began = performance.now();
    const { status } = await owner("GET", at + "/readiness");
    const took = performance.now() - began;
    assert.ok([200, 422].includes(status), String(status));
    assert.ok(took < 3000, Math.round(took) + " ms");
  }
});

const revoke = ({ client, records }: Users, number: number) =>
  client("PATCH", records + "/" + number, {
    status: "revoked",
    comment: "Please wait",
  });

test("a client can take an approval back, and nobody else can", async (t) => {
  const users = await serve(t, ":memory:", analysed(request));
  const { owner, developer, client, stranger, records, at } = users;
  const first = await decide(users, "approved");
  const second = await decide(users, "approved");
  for (const [who, status] of [
    [owner, 403],
    [developer, 403],
    [stranger, 404],
  ] as const)
    assert.equal(
      (await who("PATCH", records + "/" + second, { status: "revoked" }))
        .status,
      status,
    );
  assert.equal((await revoke(users, second)).status, 200);
  const { reply, decidedAt } = (await client("GET", records + "/" + second))
    .body;
  assert.equal(reply.revoked.comment, "Please wait");
  assert.ok(decidedAt, "the time of the approval stays");
  // The earlier approval does not come back.
  assert.equal((await owner("GET", at)).body.approvedScope, null);
  const { body } = await owner("GET", at + "/readiness");
  assert.ok(body.tasks.length);
  for (const task of body.tasks as Task[]) {
    assert.equal(task.state, waiting);
    assert.match(task.reason, /revoked/);
  }
  assert.equal((await revoke(users, second)).status, 409);
  assert.equal((await revoke(users, first)).status, 200);
  const pending = await decide(users, "pending");
  assert.equal((await revoke(users, pending)).status, 409);
  await decide(users, "approved");
  assert.deepEqual([...new Set(Object.values(await states(users)))], [ready]);
});

test("rejecting an addition keeps the work already approved", async (t) => {
  const users = await serve(t, ":memory:", analysed(request));
  await decide(users, "approved");
  await save(users, request + " Add a blog.");
  await decide(users, "rejected");
  assert.deepEqual(await states(users), {
    "Build a gallery": ready,
    "Add a contact form": ready,
    "Add a blog": waiting,
  });
});

test("a newer approved scope replaces the earlier one completely", async (t) => {
  const users = await serve(t, ":memory:", analysed(request));
  await decide(users, "approved");
  await save(users, request.replace("Add a contact form. ", ""));
  await decide(users, "approved");
  await save(users, request);
  assert.deepEqual(await states(users), {
    "Build a gallery": ready,
    "Add a contact form": waiting,
  });
});

test("the client approves the text they read, including edits", async (t) => {
  const users = await serve(
    t,
    ":memory:",
    analysed(request, { edits: { "Scope of work": "Build a gallery" } }),
  );
  await decide(users, "approved");
  assert.deepEqual(await states(users), {
    "Build a gallery": ready,
    "Add a contact form": waiting,
  });
  // Rewording the budget afterwards is a change of terms.
  await save(users, request, {
    edits: { "Scope of work": "Build a gallery", Budget: "$90" },
  });
  const { body } = await users.owner("GET", users.at + "/readiness");
  for (const task of body.tasks as Task[]) assert.equal(task.state, waiting);
  assert.match(body.tasks[0].reason, /agreed terms have changed/);
});

test("each requirement shows what is confirmed, verified, approved and ready", async (t) => {
  const state = analysed(request);
  const contact = state.result.claims.find((c) => /contact/.test(c.value))!;
  state.result.claims.push({ ...contact, id: "R50", value: "Stripe checkout" });
  const users = await serve(t, ":memory:", state);
  const number = await decide(users, "approved");
  const { body } = await users.owner("GET", users.at + "/readiness");
  const of = (value: RegExp) => {
    const { confirmed, grounded, verified, approved, ready } =
      body.requirements.find((r: { value: string }) => value.test(r.value));
    return [confirmed, grounded, verified, approved, ready]
      .map(Number)
      .join("");
  };
  assert.equal(of(/gallery/), "11111");
  assert.equal(of(/900/), "11110", "a budget is agreed, not built");
  // The client approved the scope. That cannot make up for a wrong finding.
  assert.equal(of(/Stripe/), "01000");
  assert.equal(of(/Acceptance/), "00000");
  const { content } = (await users.owner("GET", users.records + "/" + number))
    .body;
  assert.equal(content.version, body.version);
  assert.equal(content.sourceRevision, body.sourceRevision);
});

test("approval does not skip the decisions an app still needs", async (t) => {
  const app = "Create a mobile app for our gym. Add a photo gallery.";
  const users = await serve(t, ":memory:", analysed(app));
  await decide(users, "approved");
  const { body } = await users.owner("GET", users.at + "/readiness");
  const [mobile, gallery] = body.tasks as (Task & {
    id: string;
    hardBlockers: string[];
  })[];
  assert.equal(mobile.state, "Blocked by dependency");
  assert.equal(gallery.state, ready);
  const names = mobile.hardBlockers.map(
    (id) =>
      body.requirements.find((r: { id: string }) => r.id === id)
        .value as string,
  );
  assert.deepEqual(names.sort(), ["Platforms", "User accounts"]);
  assert.deepEqual(body.dependencies.invalid, []);
});

test("a crafted project cannot keep the server busy", async (t) => {
  const state = analysed(request);
  const work = state.result.claims.find((c) => /contact/.test(c.value))!;
  const open = state.result.claims.find((c) => c.status === "Missing")!;
  for (let i = 0; i < 200; i++)
    state.result.claims.push(
      { ...work, id: "W" + i },
      { ...open, id: "D" + i, decision: "store.provider" },
    );
  const users = await serve(t, ":memory:", state);
  const { status, body } = await users.owner("GET", users.at + "/readiness");
  assert.equal(status, 422);
  assert.match(body.error, /too large/);
});
