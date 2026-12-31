import { requestUrl, nav, stageView } from "./navigation.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
    const stage = (id) => stageView(p, id);
    const fits = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    await p.goto(requestUrl());
    const original = "Build a website with a contact form. No online payments.";
    await p.getByLabel("Client request").fill(original);
    await click("Analyse request");
    await p.locator(".register").waitFor();
    await stage("PRE");
    await p.getByText("Discovery review").waitFor();
    await fits();
    await stage("MID");
    const change = "Add online payments.";
    await p.getByLabel("Response draft").fill(change);
    await fits();
    await click("Open Scope Replay");
    assert.equal(await p.getByLabel("Client follow-up").inputValue(), change);
    await click("Compare requests");
    await p.getByText("Compare original and proposed briefs").click();
    await p.getByText(/Decision impact ·/).click();
    await fits();
    for (const item of await p.locator(".delta").all()) {
      const action = item.getByRole("button", { name: "Propose", exact: true });
      if (await action.count())
        await (
          (await action.isEnabled())
            ? action
            : item.getByRole("button", { name: "Ask client" })
        ).click();
    }
    await click("Revision");
    async function download(name) {
      const [file] = await Promise.all([
        p.waitForEvent("download"),
        click(name),
      ]);
      return readFile(await file.path(), "utf8");
    }
    const summary = await download("Download revision summary");
    assert.match(summary, /awaiting client approval/);
    assert.match(summary, /^Project: .+\n\nSource revision/);
    await click("Back to brief");
    await click("More exports");
    await p
      .getByLabel("Document", { exact: true })
      .selectOption("Evidence references");
    const evidence = await download("Download selection");
    assert.match(evidence, /No online payments/);
    assert.match(evidence, /Characters/);
    assert.match(evidence, /\nProject: .+\n\nSource revision/);
    await click("Close");
    assert.match(await download("Markdown"), /^Project: .+\n\nSource revision/);
    await stage("Insights");
    await p.getByText(/Planning from the brief/).waitFor();
    await p
      .locator(".insight-plan")
      .getByRole("button", { name: "Codebase", exact: true })
      .click();
    await click("View demo scan");
    await p.getByText(/API routes ·/).click();
    assert.match(await p.locator(".scan").innerText(), /GET \/gallery/);
    await fits();
    await click("Readiness");
    await p.getByRole("button", { name: "Explore demo readiness" }).click();
    await p
      .getByLabel("Filter by status")
      .selectOption("Blocked by dependency");
    assert.match(
      await p.locator(".insights").innerText(),
      /destination address/,
    );
    await click("Dependencies");
    await p.getByRole("button", { name: "Explore demo graph" }).click();
    await click("Zoom in");
    await click("Zoom out");
    await p.getByLabel("Graph module").selectOption("Gallery");
    await p.locator(".graph-plane button").last().click();
    await p.getByText("Dependency list").click();
    assert.match(await p.locator(".insights").innerText(), /Captions need/);
    await fits();
    await click("Timeline");
    await p.getByText("Save this project to track milestones.").waitFor();
    await fits();
    await click("Impact");
    await click("Open impact simulator");
    await p.locator(".draft").waitFor();
    await stage("MID");
    await p.getByLabel("Response draft").fill("Add a product gallery.");
    await click("Open Scope Replay");
    await p.getByText(/This comparison uses an earlier follow-up/).waitFor();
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
    await stage("PRE");
    assert.ok(
      (await p.locator(".cycle:visible").innerText()).includes(original),
    );
    assert.deepEqual(errors, []);
    console.log(
      width,
      "lifecycle, linked projects, Insights, impact, replay and exports passed",
    );
  }
} finally {
  await browser.close();
}
