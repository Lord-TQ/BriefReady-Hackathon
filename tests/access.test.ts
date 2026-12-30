import assert from "node:assert/strict";
import { test } from "node:test";
import { projectRoutes } from "../projects";
import { openStore } from "../store";
import { analysed, key, serve } from "./service";

// Routes a client may use. Every other project route belongs to the team, and
// anything new must be added here on purpose.
const forClients = [
  "GET /:id",
  "GET /:id/records",
  "GET /:id/records/:number",
  "POST /:id/records",
  "PATCH /:id/records/:number",
];
const forOwners = [
  "GET /:id/people",
  "POST /:id/invites",
  "DELETE /:id/invites",
  "DELETE /:id/members/:member",
  "DELETE /:id",
];
function routes() {
  const store = openStore(":memory:", key);
  const { stack } = projectRoutes(store);
  store.close();
  return stack.flatMap(({ route }) =>
    route
      ? [
          ...new Set(route.stack.map((layer) => layer.method.toUpperCase())),
        ].map((method) => ({ method, path: String(route.path) }))
      : [],
  );
}

test("every project route checks who is asking", async (t) => {
  const { at, stranger, client, developer, owner } = await serve(
    t,
    ":memory:",
    analysed("Add a contact form."),
  );
  const all = routes().filter(({ path }) => path.startsWith("/:id"));
  assert.ok(all.length >= 15, "only " + all.length + " routes found");
  for (const { method, path } of all) {
    const name = method + " " + path;
    const url = path
      .replace("/:id", at)
      .replace(":number", "1")
      .replace(":member", "nobody");
    const body = method === "GET" || method === "DELETE" ? undefined : {};
    assert.equal((await stranger(method, url, body)).status, 404, name);
    if (!forClients.includes(name))
      assert.equal((await client(method, url, body)).status, 403, name);
    if (forOwners.includes(name))
      assert.equal((await developer(method, url, body)).status, 403, name);
  }
  // Nothing above changed or removed the project.
  assert.equal((await owner("GET", at)).status, 200);
  // A client sees the project, but not the developers' working draft.
  assert.equal("state" in (await client("GET", at)).body, false);
});
