import { requestUrl, nav, stageView } from "./navigation.mjs";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
const browser = await chromium.launch(
  existsSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    ? { channel: "msedge" }
    : {},
);
try {
  for (const width of [1366, 768, 375]) {
    const p = await browser.newPage({ viewport: { width, height: 890 } });
    const errors = [];
    p.on("pageerror", (error) => errors.push(error.message));
    p.setDefaultTimeout(3300);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const stage = (id) => stageView(p, id);
    const fits = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    await p.emulateMedia({ reducedMotion: "reduce" });
    let checks = 0;
    await p.route("**/api/config", (route) =>
      route.fulfill({ json: ++checks === 1 ? {} : { gemini: true } }),
    );
    let requests = 0;
    await p.route("**/api/analyse", (route) =>
      route.fulfill(
        ++requests === 1
          ? { status: 403, json: {} }
          : { json: { mode: "incomplete" } },
      ),
    );
    await p.goto(requestUrl());

    await click("Retry service check");
    await p.getByLabel("Client request").fill("Build a gallery website.");
    await p.getByRole("checkbox", { name: /Gemini review/ }).check();
    await click("Analyse request");
    await p.getByText(/Access denied/).waitFor();
    await click("Analyse request");
    await p.getByText(/Incomplete analysis/).waitFor();
    await nav(p, "Project settings");
    for (const action of [
      "Sign in",
      "Register",
      "Recover account",
      "Invite to project",
    ]) {
      await p.getByLabel("Account action").selectOption(action);
      assert.ok(await p.locator("fieldset input").first().isDisabled());
      await fits();
    }
    const clear = p.getByRole("button", { name: "Clear session…" });
    await p.evaluate(() => (window.decline = true));
    await clear.focus();
    await p.keyboard.press("Enter");
    await p.getByRole("dialog").waitFor();
    await p.keyboard.press("Escape");
    assert.equal(await p.getByRole("dialog").count(), 0);
    assert.ok(await clear.evaluate((e) => document.activeElement === e));
    await nav(p, "Projects");
    await click("View dependency graph");
    await p.getByRole("heading", { name: "Dependency graph" }).waitFor();
    await fits();
    assert.ok(
      await p.getByRole("heading", { name: "Dependency graph" }).isVisible(),
    );
    await nav(p, "Requirements");
    await p
      .getByText(/simulated voice note/)
      .first()
      .waitFor();
    await click("Analyse request");
    await click("Conflicts");
    assert.equal(await p.locator(".register:visible article").count(), 2);
    await stage("PRE");
    await p.getByText("Discovery review").waitFor();
    await fits();
    await stage("MID");
    await click("Use demo payment request");
    await click("Open Scope Replay");
    await click("Compare requests");
    await p.locator(".delta:visible").first().waitFor();
    await fits();
    await stage("POST");
    await click("Use demo bug report");
    await click("Start new cycle");
    assert.match(
      await p.getByRole("textbox", { name: "Client request" }).inputValue(),
      /Safari/,
    );
    await click("Analyse request");
    await p.locator(".register:visible").waitFor();
    await fits();
    assert.equal(requests, 2);
    assert.deepEqual(errors, []);
    console.log(
      width,
      "settings, permissions, invalid responses, demo and linked bug review passed",
    );
    await p.close();
  }
} finally {
  await browser.close();
}
