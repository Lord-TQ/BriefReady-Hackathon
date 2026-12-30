import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { test } from "node:test";

const root = resolve(import.meta.dirname, "..");
async function freePort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, "close");
  return port;
}
test("the dev server saves projects but never serves the database or keys", async (t) => {
  // Git ignores *.local. The files sit inside the folder Vite serves.
  const name = "dev-server-" + process.pid + ".local";
  const dir = join(root, name);
  mkdirSync(dir);
  const marker = "MARKER-" + process.pid;
  for (const file of [".env", "open.txt", "copy.db-journal", "database.key"])
    writeFileSync(join(dir, file), marker);
  const port = await freePort();
  const child = spawn(process.execPath, ["--import", "tsx", "server.ts"], {
    cwd: root,
    env: {
      ...process.env,
      GEMINI_API_KEY: "",
      DATABASE_KEY: Buffer.alloc(32, 7).toString("base64"),
      HOST: "127.0.0.1",
      PORT: String(port),
      DATABASE_PATH: name + "/projects.db",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  let log = "";
  child.stderr.on("data", (d) => (log += d));
  await new Promise<void>((ready, fail) => {
    child.stdout.on("data", (d) => String(d).includes("listening") && ready());
    child.once("exit", () => fail(Error("Server stopped: " + log)));
  });
  const site = "http://127.0.0.1:" + port;
  const list = await fetch(site + "/api/projects");
  assert.deepEqual(await list.json(), []);
  assert.equal(list.headers.get("cache-control"), "no-store");
  const made = await fetch(site + "/api/projects", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: list.headers.get("set-cookie")!.split(";")[0],
    },
    body: JSON.stringify({ name: marker }),
  });
  assert.equal(made.status, 201);

  const read = async (path: string) => (await fetch(site + path)).text();
  // Proves the folder is reachable, so the refusals below mean something.
  assert.match(await read("/" + name + "/open.txt"), new RegExp(marker));
  const absolute = "/@fs/" + dir.replaceAll("\\", "/").replaceAll(" ", "%20");
  const files = [
    "projects.db",
    "PROJECTS.DB",
    "copy.db-journal",
    ".env",
    "database.key",
  ];
  const endings = [
    "",
    "?raw",
    "?import&raw",
    "?url",
    "?import&url&inline",
    "::$DATA",
    ".",
    "%20",
  ];
  const paths = ["/" + name, absolute].flatMap((base) =>
    files.flatMap((file) => endings.map((end) => base + "/" + file + end)),
  );
  const encoded = Buffer.from(marker).toString("base64").slice(0, 12);
  await Promise.all(
    paths.map(async (path) => {
      const text = await read(path);
      for (const secret of [marker, encoded, "SQLite format"])
        assert.ok(!text.includes(secret), path);
    }),
  );
});
