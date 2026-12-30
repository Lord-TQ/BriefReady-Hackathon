import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { inspectRepository } from "../src/understand/codebase";
import { githubName, ingest } from "../src/understand/repository";
import { compareSnapshots } from "../src/understand/codeChanges";
async function zip(files: Record<string, string | Buffer>) {
  const z = new JSZip();
  for (const [path, data] of Object.entries(files)) z.file(path, data);
  return {
    kind: "zip" as const,
    id: "store",
    bytes: await z.generateAsync({ type: "nodebuffer" }),
  };
}
test("public roots normalize safely", () => {
  assert.equal(githubName(" HTTPS://GitHub.com/Team/App.GIT/ "), "Team/App");
  for (const p of [
    "-team/a",
    "a--b/repo",
    "x/..",
    "x/a./",
    "a/repo/tree/main",
    "a/repo?q",
    "a/b#x",
    "a/b%2Fc",
    "x/aux",
    "a/b\\c",
  ])
    assert.throws(() => githubName("https://github.com/" + p));
});
test("safe provider diagnostics and malformed archives", async (t) => {
  const input = { kind: "github" as const, url: "https://github.com/team/app" };
  const redirect = () =>
    Response.redirect("https://codeload.github.com/team/app/zip/main", 302);
  for (const [status, re] of [
    [404, /missing/],
    [403, /denied/],
    [429, /limited/],
    [500, /Cannot read/],
  ] as const) {
    const f = t.mock.method(
      globalThis,
      "fetch",
      async () => new Response("private detail", { status }),
    );
    await assert.rejects(ingest(input), re);
    f.mock.restore();
  }
  const timeout = t.mock.method(globalThis, "fetch", async () => {
    throw new DOMException("private detail", "TimeoutError");
  });
  await assert.rejects(ingest(input), /timed out/);
  timeout.mock.restore();
  const mixed = await zip({ "a/x.ts": "x", "b/y.ts": "y" });
  for (const [reply, expected] of [
    [new Response(""), /Empty/],
    [new Response(null, { status: 404 }), /empty/],
    [
      new Response("x", { headers: { "Content-Length": "16777217" } }),
      /16 MiB/,
    ],
    [new Response(new Uint8Array(mixed.bytes)), /unsafe/],
  ] as const) {
    let n = 0;
    const f = t.mock.method(globalThis, "fetch", async () =>
      n++ ? reply : redirect(),
    );
    await assert.rejects(ingest(input), expected);
    f.mock.restore();
  }
});
test("skip excluded fixture assets only, reject duplicate and unsafe names and retain limits", async () => {
  const tree = await ingest(
    await zip({
      "shop/test/fixtures/% of dogs.txt": "ignored",
      "shop/test/fixtures/snow ☃/.gitkeep": "",
      "shop/ui/App.tsx": "ok",
      "shop/api/a.py": "ok",
      "shop/cache/a.py": "no",
      "shop/node_modules/x.ts": "no",
      "shop/.git/info.js": "no",
      "shop/config.env.ts": "no",
      "shop/binary.ts": Buffer.from([0]),
      "shop/video.bin": "no",
    }),
  );
  assert.deepEqual(
    [...tree.files.keys()],
    ["shop/ui/App.tsx", "shop/api/a.py"],
  );
  assert.equal(tree.coverage.unreadable, 1);
  for (const path of [
    "src/%2e%2e.ts",
    "test/%2e%2e/a.txt",
    "test/☃.ts",
    "src/X.ts",
    "test/../x.txt",
  ])
    await assert.rejects(
      ingest(await zip({ "src/x.ts": "x", [path]: "x" })),
      /unsafe/,
    );
  // A synthetic central directory size exercises the expansion guard without decompressing large data.
  const huge = await zip({ "ignored.bin": "x" });
  huge.bytes.writeUInt32LE(
    64 * 1024 ** 2 + 1,
    huge.bytes.indexOf(Buffer.from("504b0102", "hex")) + 24,
  );
  await assert.rejects(ingest(huge), /unsafe/);
});
test("mixed storefront actions are distinct, grounded, and scoped to inspected code", async () => {
  const request =
    "I already have an e-commerce website. Add Google login, fix checkout performance and remove cash on delivery.";
  const input = await zip({
    "app/auth.ts": "auth.signInWithPassword(input)",
    "app/components/Checkout.tsx": "export function Checkout(){return null}",
    "api/orders.ts": "export function cashOnDelivery(){}",
    "docs/payment.ts": "ignored",
  });
  const a = await inspectRepository(input, request);
  assert.deepEqual(a.candidates.map((x) => x.file).sort(), [
    "api/orders.ts",
    "app/auth.ts",
    "app/components/Checkout.tsx",
  ]);
  const notes = a.warnings.join(" ");
  assert.match(notes, /Google login · Addition candidate/);
  assert.match(
    notes,
    /Checkout · Modification candidate · app\/components\/Checkout.tsx line 1/,
  );
  assert.match(
    notes,
    /Cash on delivery · Removal candidate · api\/orders.ts line 1/,
  );
  assert.match(notes, /preserve unrelated/);
  assert.doesNotMatch(
    (
      await inspectRepository(input, "Do not remove cash on delivery.")
    ).warnings.join(" "),
    /Removal candidate/,
  );
  const restricted = await inspectRepository(input, request, {
    limits: { files: 1 },
  });
  assert.match(restricted.warnings.join(" "), /Insufficient evidence/);
});
test("route, data and stack changes carry separate snapshot evidence", async () => {
  const before = await inspectRepository(
    await zip({
      "app/api/items/route.ts": "export async function GET(){}",
      "api.py":
        "from flask import Flask\n@app.route('/checkout',methods=['POST'])\ndef checkout(): pass",
      "db.ts": "import {DatabaseSync} from 'node:sqlite'",
      Dockerfile: "# no deployment proof",
      "pay.ts": "function checkout(){}",
    }),
    "Fix checkout",
  );
  const after = await inspectRepository(
    await zip({
      "app/api/items/route.ts": "export async function POST(){}",
      "db.ts": "import {PrismaClient} from '@prisma/client'",
      "pay.ts": "stripe.checkout.sessions.create(data)",
      "new.js": "app.get('/shop',handler)",
    }),
    "Fix checkout",
  );
  const diff = compareSnapshots(before, after);
  assert.ok(
    diff.observedBeforeOnly.some(
      (x) => x.value === "POST /checkout" && x.line === 2,
    ),
  );
  assert.ok(diff.observedBeforeOnly.some((x) => x.value === "SQLite"));
  assert.ok(diff.observedAfterOnly.some((x) => x.value === "Prisma"));
  assert.ok(
    diff.observedAfterOnly.some((x) => x.value.startsWith("POST handler")),
  );
  assert.ok(diff.changedEvidenceGrades.some((x) => x.topic === "payment"));
  assert.ok(diff.affectedCandidates.includes("pay.ts"));
  assert.ok(!before.observed.some((x) => x.value === "Docker"));
  assert.deepEqual(diff.onlyAfter, ["new.js"]);
  assert.ok(diff.onlyBefore.includes("api.py"));
  assert.ok(diff.modified.includes("pay.ts"));
});
