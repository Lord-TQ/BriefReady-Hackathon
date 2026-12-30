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
    const p = await browser.newPage({ viewport: { width, height: 880 } });
    p.setDefaultTimeout(3500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    await p.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
    await p
      .getByLabel("Client request")
      .fill(
        "Build a website with a contact form. Budget is ₹5000. Budget is ₹7000. No online payments.",
      );
    await click("Analyse request");
    const reg = p.locator(".register");
    await click("All findings");
    await reg.getByLabel("Search requirements").fill("5000");
    assert.equal(await reg.locator(".reg-row").count(), 1);
    await reg.getByLabel("Sort requirements").selectOption("Priority");
    await click("Work items");
    assert.ok(await reg.locator("article").count());
    await click("Exclusions");
    assert.match(await reg.innerText(), /No online payments/i);
    await click("Conflicts");
    assert.equal(await reg.locator("article").count(), 2);
    await reg
      .getByLabel("Proposed response")
      .selectOption("Provide a correction");
    await reg
      .getByLabel("Review comment")
      .fill("Please confirm the upper limit");
    await click("Assumptions");
    await reg.locator("summary").click();
    assert.match(await reg.innerText(), /Rejected/);
    await click("Revisions");
    assert.match(await reg.innerText(), /Scope Replay/);
    await click("Decisions");
    await reg.locator("summary").first().click();
    await reg
      .getByLabel("Proposed response")
      .first()
      .selectOption("Request correction");
    await reg.getByLabel("Review comment").first().fill("Add details");
    await click("Trace");
    await reg.locator("summary").first().click();
    await reg.getByText("Inspect original").first().click();
    await p.locator(".source mark").first().waitFor();
    await click("Open brief");
    await p.getByLabel("Jump to brief section").selectOption("0");
    await p
      .getByLabel("Scope of work", { exact: true })
      .fill("Edited website scope");
    await p.getByText("Generated text and evidence").click();
    assert.match(
      await p.locator(".original-section").innerText(),
      /Build a website/,
    );
    await click("Review analysis");
    await click("Conflicts");
    assert.equal(
      await reg.getByLabel("Review comment").inputValue(),
      "Please confirm the upper limit",
    );
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
    console.log(width, "register, evidence, drafts and brief passed");
  }
} finally {
  await browser.close();
}
