// One project through every stage: discovery, development and maintenance.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { analyse } from "../src/pipeline";
import { compare, preview, replayFindings } from "../src/replay";
import { openStore } from "../store";
import { analysed, key, serve } from "./service";

const root = mkdtempSync(join(tmpdir(), "briefready-stages-"));
after(() => rmSync(root, { recursive: true, force: true }));

test("requests, changes, delivery and maintenance survive a restart", async (t) => {
  const path = join(root, "projects.db");
  const text = "Build a website with a photo gallery. Budget $900.";
  const base = analysed(text);
  const { at, stop, owner, developer, client, stranger, records } = await serve(
    t,
    path,
    base,
  );
  const ok = async (call: ReturnType<typeof owner>, status = 200) => {
    const { body, status: got } = await call;
    assert.equal(got, status, JSON.stringify(body));
    return body;
  };
  const decide = (number: number, body: object) =>
    ok(client("PATCH", records + "/" + number, body));
  const share = async (extra = {}) => {
    const { version } = await ok(owner("GET", at));
    const body = { kind: "scope", title: "Scope", version, ...extra };
    return (await ok(developer("POST", records, body), 201)).number as number;
  };
  const ask = async (topic: string, words: string) =>
    (
      await ok(
        client("POST", records, { kind: "request", topic, text: words }),
        201,
      )
    ).number as number;

  // Before development: the client agrees to the scope.
  const first = await share();
  await decide(first, { status: "approved" });

  // During development: feedback, then a change to what was agreed.
  await ask("feedback", "The gallery looks great.");
  const change = await ask("change", "Add a price list. Budget is now $1,200.");
  const { content } = await ok(developer("GET", records + "/" + change));
  assert.equal(content.topic, "change");
  const changes = compare(
    base.result.claims,
    replayFindings(text, content.text, analyse(content.text).claims),
  );
  const { claims } = preview(
    base.result.claims,
    changes,
    Object.fromEntries(changes.map((c) => [c.next.id, "propose" as const])),
  );
  const followup = { source: content.text, claims };
  const refused = await share({ followup });
  await decide(refused, { status: "rejected", comment: "Keep it at $1,000." });
  // Saying no to a change leaves the agreed scope in force.
  assert.equal((await ok(owner("GET", at))).approvedScope, first);
  const revised = await share({ followup });
  await decide(revised, { status: "approved" });
  assert.equal((await ok(owner("GET", at))).approvedScope, revised);
  // Both versions stay readable, so they can be compared.
  const budget = async (number: number) => {
    const { content } = await ok(client("GET", records + "/" + number));
    return content.brief.map((s: { body: string }) => s.body).join("\n");
  };
  assert.match(await budget(first), /900/);
  assert.match(await budget(revised), /1,200/);
  assert.doesNotMatch(await budget(revised), /900/);

  // Progress is part of the saved project.
  const done = base.result.claims.find((c) => c.category === "Feature")!.id;
  const { version } = await ok(developer("GET", at));
  await ok(
    developer("PATCH", at, { version, state: { ...base, checked: [done] } }),
  );
  const { number: delivery } = await ok(
    developer("POST", records, {
      kind: "delivery",
      title: "Finished site",
      url: "https://example.com/preview",
    }),
    201,
  );
  await decide(delivery, { status: "approved", comment: "Accepted." });

  // After delivery: a bug starts a new cycle linked to this project.
  const bug = await ask("bug", "The gallery is blank on Safari.");
  const cycle = { name: "Shop · Bug report", parentId: at.slice(1) };
  for (const outsider of [client, stranger])
    assert.equal((await outsider("POST", "", cycle)).status, 404);
  const next = await ok(
    developer("POST", "", {
      ...cycle,
      state: analysed("The gallery is blank on Safari."),
    }),
    201,
  );
  await ok(developer("PATCH", records + "/" + bug, { status: "handled" }));

  // Opened again from the file, everything is still there.
  await stop();
  const store = openStore(path, key);
  t.after(() => store.close());
  const history = store
    .records(at.slice(1))
    .map((r) => [r.number, r.title, r.status])
    .reverse();
  assert.deepEqual(history, [
    [first, "Scope", "approved"],
    [first + 1, "Feedback", "pending"],
    [change, "Modification request", "pending"],
    [refused, "Scope", "rejected"],
    [revised, "Scope", "approved"],
    [delivery, "Finished site", "approved"],
    [bug, "Bug report", "handled"],
  ]);
  assert.equal(
    store.record(at.slice(1), refused)!.reply!.comment,
    "Keep it at $1,000.",
  );
  assert.equal(next.parentId, at.slice(1));
  assert.equal(next.role, "owner");
});
