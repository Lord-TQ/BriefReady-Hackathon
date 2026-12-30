import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
const browser = await chromium.launch(
  existsSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    ? { channel: "msedge" }
    : {},
);
try {
  for (const width of [1366, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 890 } });
    const errors = [];
    p.on("pageerror", (error) => errors.push(error.message));
    p.setDefaultTimeout(3300);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const stage = (id) => p.getByLabel("Project views").selectOption(id);
    const fits = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    await p.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
    const original = "Build a website with a contact form. No online payments.";
    await p.getByLabel("Client request").fill(original);
    await click("Analyse request");
    await p.locator(".register").waitFor();
    await stage("PRE");
    await p.getByText("Discovery review").waitFor();
    await fits();
    await click("MID Development");
    const change = "Add online payments.";
    await p.getByLabel("Response draft").fill(change);
    await fits();
    await click("Open Scope Replay");
    assert.equal(await p.getByLabel("Client follow-up").inputValue(), change);
    await stage("POST");
    await p.getByLabel("Request type").selectOption("Bug report");
    await p.getByLabel("Change description").fill("Fix the contact form.");
    await fits();
    await click("Start new cycle");
    assert.equal(
      await p.locator("textarea:visible").first().inputValue(),
      "Fix the contact form.",
    );
    await click("Previous project");
    await stage("POST");
    assert.match(await p.locator(".cycle:visible").innerText(), /Bug report 1/);
    await click("PRE Discovery");
    assert.ok(
      (await p.locator(".cycle:visible").innerText()).includes(original),
    );
    assert.deepEqual(errors, []);
    console.log(width, "PRE, MID, POST and linked project isolation passed");
  }
} finally {
  await browser.close();
}
