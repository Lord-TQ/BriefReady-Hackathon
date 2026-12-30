import assert from "node:assert/strict";
import { mkdir, mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { inspectCodebase } from "../src/understand/codebase";

test("read-only source inspection returns observed facts and separate candidate areas", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "briefready-repo-"));
  const folder = join(root, "src");
  await mkdir(folder);
  const files = {
    "package.json": JSON.stringify({
      dependencies: { react: "1", express: "2" },
      scripts: { start: "must not run" },
    }),
    "src/server.ts":
      "app.post('/api/login', handler);\nconst user = auth.signInWithOAuth(input);\napp.get('/api/dashboard', dashboard);",
    "src/Account.tsx": "export function Account() { return null; }",
    ".env": "TEST_TOKEN=secret-marker",
    "src/credentials.ts": "app.get('/secret-marker', handler);",
    "src/server.test.ts": "app.get('/fixture-route', handler);",
  };
  t.after(async () => {
    for (const name of Object.keys(files)) await unlink(join(root, name));
    await rmdir(folder);
    await rmdir(root);
  });
  for (const [name, text] of Object.entries(files))
    await writeFile(join(root, name), text);
  const result = await inspectCodebase(root, "Add Google login");
  assert.ok(
    result.observed.some(
      (fact) => fact.value === "React" && fact.file === "package.json",
    ),
  );
  assert.ok(
    result.observed.some(
      (fact) => fact.value === "POST /api/login" && fact.line === 1,
    ),
  );
  assert.ok(
    result.observed.some(
      (fact) => fact.value === "auth.signInWithOAuth" && fact.line === 2,
    ),
  );
  assert.ok(
    result.observed.some(
      (fact) => fact.kind === "component" && fact.value === "Account",
    ),
  );
  assert.ok(result.candidates.some(({ file }) => file === "src/server.ts"));
  assert.equal(result.inspectedFiles, 3);
  assert.doesNotMatch(
    JSON.stringify(result),
    /secret-marker|credentials|must not run|fixture-route/,
  );
  const dashboard = await inspectCodebase(root, "Fix the dashboard");
  assert.deepEqual(
    dashboard.candidates.map(({ file }) => file),
    ["src/server.ts"],
  );
});
