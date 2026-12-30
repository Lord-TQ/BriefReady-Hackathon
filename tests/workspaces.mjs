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
  for (const width of [1366, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 880 } });
    p.setDefaultTimeout(3500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    await p.goto(requestUrl());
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
    await reg.getByRole("button", { name: "Decisions", exact: true }).click();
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
    const role = p.getByLabel("Workspace view");
    const view = p.locator(".role-view:visible");
    const fits = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    await role.selectOption("Client");
    assert.match(await view.innerText(), /Edited website scope/);
    await view.locator("summary").first().click();
    assert.equal(
      await view.getByLabel("Review comment").first().inputValue(),
      "Add details",
    );
    await view.getByLabel("Review comment").first().fill("Shared review note");
    await view.getByLabel("Request type").selectOption("Modification request");
    await view.getByLabel("Message draft").fill("Add a second gallery");
    await fits();
    await role.selectOption("Developer");
    assert.match(await view.innerText(), /Shared review note/);
    assert.match(await view.innerText(), /Add a second gallery/);
    assert.match(await view.innerText(), /Edited website scope/);
    await view.getByLabel("Requirement category").selectOption("Budget");
    assert.equal(
      await view.locator(".reg-row").filter({ hasText: "Budget" }).count(),
      2,
    );
    await view.getByLabel("Requirement priority").selectOption({ index: 1 });
    await fits();
    assert.ok(
      (await view.getByLabel("Search requirements").boundingBox()).width > 120,
    );
    if (process.env.PREVIEW_DIR)
      await p.screenshot({
        path:
          process.env.PREVIEW_DIR + "/BriefReady-Developer-" + width + ".png",
      });
    await nav(p, "Projects");
    await click("Juniper Studio");
    await p
      .locator("button.primary:visible")
      .filter({ hasText: "Analyse request" })
      .click();
    await p.locator(".register:visible").waitFor();
    await role.selectOption("Developer");
    assert.doesNotMatch(
      await view.innerText(),
      /Shared review note|second gallery/,
    );
    await view.getByText("Example approval history · Demo").click();
    await view.getByLabel("Demo module").selectOption("Contact");
    assert.match(await view.innerText(), /Send enquiries/);
    assert.doesNotMatch(await view.innerText(), /Collection grid/);
    await fits();
    await nav(p, "Projects");
    await click("My project");
    await role.selectOption("Client");
    assert.equal(
      await view.getByLabel("Message draft").inputValue(),
      "Add a second gallery",
    );
    if (process.env.PREVIEW_DIR)
      await p.screenshot({
        path: process.env.PREVIEW_DIR + "/BriefReady-Client-" + width + ".png",
      });
    await click("Edit request");
    await p.locator("textarea:visible").first().fill("New source");
    await role.selectOption("Developer");
    assert.doesNotMatch(await view.innerText(), /Edited website scope/);
    assert.match(await view.innerText(), /Analyse the current request/);
    assert.deepEqual(errors, []);
    console.log(width, "register, evidence, drafts and brief passed");
  }
} finally {
  await browser.close();
}
