import { requestUrl, nav, stageView } from "./navigation.mjs";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import JSZip from "jszip";
const browser = await chromium.launch(
  existsSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    ? { channel: "msedge" }
    : {},
);
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 880 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(5000);
  const button = (name) =>
    p.getByRole("button", { name, exact: typeof name === "string" });
  const click = (name) => button(name).click();
  const stage = (name) => stageView(p, name);
  const start = () => click(/^(Start|Retry) scan$/);
  const zip = p.getByLabel(/Source ZIP/);
  const upload = (buffer) =>
    zip.setInputFiles({
      name: "Store.zip",
      mimeType: "application/zip",
      buffer,
    });
  const url = p.getByLabel("Public GitHub repository");
  const content = await new JSZip()
    .file(
      "shop/src/checkout.ts",
      "export function Checkout() {return null}\napp.post('/checkout', handler)",
    )
    .file(
      "shop/package.json",
      JSON.stringify({ dependencies: { express: "4.1" } }),
    )
    .generateAsync({ type: "nodebuffer" });
  const target = requestUrl();
  await p.goto(target);
  await click("Scan existing codebase");
  for (const s of [
    "http://github.com/a/b",
    "https://github.com/foo/bar/tree/main",
    "https://github.com@other.com/x/y",
  ]) {
    await url.fill(s);
    assert.ok(await button("Start scan").isDisabled());
  }
  for (const f of [Buffer.alloc(0), Buffer.alloc(16777217)]) {
    await upload(f);
    assert.ok(await button("Start scan").isDisabled());
    await click("Remove ZIP");
  }
  await upload(Buffer.from("invalid zip"));
  await start();
  await p.getByText(/Invalid or unsafe ZIP/).waitFor();
  await upload(content);
  await start();
  await p.getByText(/Scan complete/).waitFor({ timeout: 20000 });
  await p.getByText(/API routes ·/).click();
  assert.match(await p.locator(".scan:visible").innerText(), /POST \/checkout/);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await nav(p, "Requirements");
  const source = "Add Google login and fix checkout performance.";
  await p.getByRole("textbox", { name: "Client request" }).fill(source);
  await click("Analyse request");
  await p.locator(".register:visible").waitFor();
  await stage("Insights");
  await p.getByText(/Earlier request/).waitFor();
  await start();
  await p.getByText(/Scan complete/).waitFor({ timeout: 20000 });
  await p.locator(".changeGroups > summary").click();
  assert.match(
    await p.locator(".changeGroups").innerText(),
    /Snapshot [a-f0-9]{12}/,
  );
  await p.locator(".changeGroups details summary").first().click();
  assert.match(await p.locator(".changeGroups").innerText(), /checkout.ts/);
  await stage("Developer");
  await p
    .getByText(/checkout.ts ·/)
    .first()
    .waitFor();
  await nav(p, "Projects");
  await click("Juniper Studio");
  await stage("Insights");
  const plan = p.locator(".insight-plan");
  const provider = plan.getByLabel("Payment provider");
  const date = plan.getByLabel("Proposed review date");
  await provider.waitFor();
  assert.equal(await date.count(), 0);
  await provider.check();
  await date.fill("2027-02-26");
  await provider.uncheck();
  assert.equal(await date.count(), 0);
  await provider.check();
  assert.equal(await date.inputValue(), "");
  await plan.getByRole("button", { name: "Codebase", exact: true }).click();
  await p.getByText(/Open a non-demo/).waitFor();
  assert.equal(await p.locator(".scan:visible").count(), 0);
  await nav(p, "Projects");
  await click("+ New project");
  await p.getByLabel("Project name").fill("Second store");
  await click("Create project");
  await stage("Insights");
  assert.equal(await p.locator(".scan:visible").count(), 0);
  await upload(
    await new JSZip()
      .file("api.js", "app.get('/delivery',handler)")
      .generateAsync({ type: "nodebuffer" }),
  );
  await start();
  await p.getByText(/Scan complete/).waitFor({ timeout: 15000 });
  await p.getByText(/API routes ·/).click();
  assert.match(await p.locator(".scan:visible").innerText(), /GET \/delivery/);
  assert.doesNotMatch(
    await p.locator(".scan:visible").innerText(),
    /checkout.ts/,
  );
  await p.reload();
  await nav(p, "Projects");
  await click("Load saved projects");
  await click(/^Open My project ·/);
  // An analysed project reopens on its findings.
  await p
    .locator(".steps")
    .getByRole("button", { name: /Request/ })
    .click();
  await button("View codebase evidence").waitFor();
  await click("View codebase evidence");
  await p.getByText("Saved scan 2", { exact: true }).waitFor();
  assert.match(await p.locator(".scan:visible").innerText(), /checkout.ts/);
  await p.getByText("Compare saved snapshots").click();
  await click("Compare scans");
  await p.getByText("Snapshot differences").waitFor();
  await click(/^Scan 1 ·/);
  await p.getByText(/Earlier request/).waitFor();
  console.log(
    "Real ZIP, validation, failed archive, analysis, rescan, history, mobile, demo isolation and restore passed",
  );
  await p.setViewportSize({ width: 1366, height: 900 });
  const repo = "https://github.com/expressjs/cookie-parser.git/";
  await url.fill(repo);
  await url.press("Tab");
  await p.route(
    "**/scans",
    async (route) => {
      await new Promise((done) => setTimeout(done, 900));
      await route.abort().catch(() => {});
    },
    { times: 1 },
  );
  const request = p.waitForRequest(
    (r) => r.url().endsWith("/scans") && r.method() === "POST",
  );
  await start();
  assert.deepEqual((await request).postDataJSON(), {
    url: "https://github.com/expressjs/cookie-parser",
  });
  await click("Stop waiting");
  await p.getByText(/Stopped waiting/).waitFor();
  if (process.env.LIVE_PUBLIC_SCAN) {
    await start();
    await p
      .getByText(
        /Scan complete|Cannot read GitHub|scan did not finish|Invalid or unsafe/,
      )
      .first()
      .waitFor({ timeout: 80000 });
    console.log(
      (await p.locator(".insights:visible").innerText()).slice(0, 930),
    );
    await p.getByText(/Scan complete/).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log("GitHub submission and cancellation passed");
} finally {
  await browser.close();
}
