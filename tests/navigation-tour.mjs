import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath:
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  headless: true,
});
const previewTitles = [
  "Enter a client request",
  "Add supporting files",
  "Analyse the request",
  "Explore the analysis",
  "Resolve open decisions",
  "Review and export the brief",
  "Compare changes",
  "Build and support",
];
try {
  for (const viewport of [
    { width: 1400, height: 900 },
    { width: 375, height: 800 },
  ]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    const writes = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.url().includes("/api/") && r.method() !== "GET")
        writes.push(r.url());
    });
    await page.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
    await page
      .getByRole("dialog", { name: "Start a project" })
      .waitFor({ timeout: 30000 });
    assert.match(await page.getByRole("dialog").innerText(), /1 of 9/);
    for (const title of previewTitles) {
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Next" })
        .click();
      await page.getByRole("dialog", { name: title }).waitFor();
      const target = {
        "Explore the analysis": "step-Analysis",
        "Resolve open decisions": "step-Decisions",
        "Review and export the brief": "step-Brief",
      }[title];
      if (target) {
        await page.waitForFunction((name) => {
          const spotlight = document
            .querySelector(".navigation-tour-spotlight")
            ?.getBoundingClientRect();
          const element = Array.from(
            document.querySelectorAll(`[data-tour-detail="${name}"]`),
          ).find(
            (node) => !node.closest("[hidden]") && node.getClientRects().length,
          );
          const rect = element?.getBoundingClientRect();
          return (
            spotlight &&
            rect &&
            Math.abs(spotlight.top - (rect.top - 5)) < 2 &&
            Math.abs(spotlight.left - (rect.left - 5)) < 2
          );
        }, target);
      }
    }
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Back" })
      .click();
    await page.getByRole("dialog", { name: "Compare changes" }).waitFor();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Skip tour" })
      .click();
    assert.equal(await page.locator(".navigation-tour-panel").count(), 0);
    await page.reload();
    assert.equal(await page.locator(".navigation-tour-panel").count(), 0);
    if (viewport.width < 960)
      await page.getByRole("button", { name: "Toggle navigation" }).click();
    await page.getByRole("button", { name: "Quick guide" }).click();
    await page.getByRole("button", { name: "Start navigation tour" }).click();
    await page.getByRole("dialog", { name: "Start a project" }).waitFor();
    for (const title of previewTitles) {
      await page.getByRole("dialog").getByRole("button", { name: "Next" }).click();
      await page.getByRole("dialog", { name: title }).waitFor();
    }
    await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
    assert.equal(await page.locator(".navigation-tour-panel").count(), 0);
    await page.getByLabel("Client request").waitFor({ state: "visible" });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    console.log(`passed ${viewport.width}px`);
    await page.close();
  }
  const analysed = await browser.newPage({
    viewport: { width: 1400, height: 900 },
  });
  await analysed.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
  await analysed
    .getByRole("dialog")
    .getByRole("button", { name: "Skip tour" })
    .click();
  await analysed
    .getByRole("button", { name: "Requirements", exact: true })
    .click();
  await analysed
    .getByLabel("Client request")
    .fill("Build a website with a contact form for our clothing brand.");
  await analysed.getByRole("button", { name: "Analyse request" }).click();
  await analysed.getByText("Scope analysis").waitFor();
  await analysed.getByRole("button", { name: "Quick guide" }).click();
  await analysed.getByRole("button", { name: "Start navigation tour" }).click();
  for (const title of previewTitles.slice(0, 4)) {
    await analysed
      .getByRole("dialog")
      .getByRole("button", { name: "Next" })
      .click();
    await analysed.getByRole("dialog", { name: title }).waitFor();
  }
  await analysed.waitForFunction(() => {
    const spotlight = document
      .querySelector(".navigation-tour-spotlight")
      ?.getBoundingClientRect();
    const target = document
      .querySelector('[data-tour-detail="register"]')
      ?.getBoundingClientRect();
    return (
      spotlight && target && Math.abs(spotlight.top - (target.top - 5)) < 2
    );
  });
  assert.equal(await analysed.locator(".navigation-tour-note").count(), 0);
  console.log("passed analysed project spotlight");
  await analysed.close();
} finally {
  await browser.close();
}
