import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { TestContext } from "node:test";
import express from "express";
import { projectRoutes } from "../projects";
import { openStore } from "../store";
import { analyse } from "../src/pipeline";
import type { Result } from "../src/types";

export const key = () => Buffer.alloc(32, 7);
export const analysed = (source: string, extra = {}) => ({
  source,
  sourceRevision: 1,
  result: { ...analyse(source), sourceRevision: 1 } as Result,
  ...extra,
});
// A project with an owner, a developer, two clients and an outsider.
export async function serve(t: TestContext, path = ":memory:", state?: object) {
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
