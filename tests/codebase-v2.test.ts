import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { ingest, githubName } from "../src/understand/repository";
export async function archive(files: Record<string, string>) {
  const zip = new JSZip();
  for (const [k, v] of Object.entries(files)) zip.file(k, v);
  return {
    kind: "zip" as const,
    bytes: await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    }),
  };
}
test("archive ingestion excludes private paths without extraction", async () => {
  const s = await ingest(
    await archive({
      "src/a.ts": "ok",
      ".env": "secret",
      "tests/foo.ts": "x",
      "private/k.py": "x",
    }),
  );
  assert.deepEqual([...s.files], [["src/a.ts", "ok"]]);
  assert.deepEqual(s.testDirs, ["tests"]);
});
test("reject traversal, malformed archives and arbitrary URLs", async () => {
  await assert.rejects(ingest(await archive({ "../x.ts": "x" })));
  await assert.rejects(ingest({ kind: "zip", bytes: Buffer.from("bad") }));
  assert.equal(githubName("https://github.com/test/app.git"), "test/app");
  for (const url of [
    "http://localhost/x",
    "https://github.com@localhost/user/repo",
    "https://github.com/user/..",
    "https://github.com/a/b?x",
  ])
    assert.throws(() => githubName(url));
});
