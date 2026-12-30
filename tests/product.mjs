import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch(
  existsSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    ? { channel: "msedge" }
    : {},
);
try {
  for (const width of [1366, 768, 375]) {
    const p = await browser.newPage({ viewport: { width, height: 900 } });
    p.setDefaultTimeout(3000);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    await p.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
    await p.locator("textarea:visible").fill("Original draft");
    await click("Dashboard");
    await p.getByText("Session only", { exact: false }).waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await click("+ New project");
    await p.getByLabel("Project name", { exact: true }).fill("Test studio");
    await click("Create project");
    assert.equal(await p.locator("textarea:visible").inputValue(), "");
    await click("Projects");
    await click("My project");
    assert.equal(
      await p.locator("textarea:visible").inputValue(),
      "Original draft",
    );
    await p.getByLabel("Project views").selectOption("PRE");
    await click("Open requirements");
    await p.close();
    console.log(width, "project navigation passed");
  }
} finally {
  await browser.close();
}
