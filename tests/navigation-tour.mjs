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
    // Record every place each card is visibly painted, frame by frame.
    await page.addInitScript(() => {
      window.cardPositions = {};
      const sample = () => {
        const panel = document.querySelector(".navigation-tour-panel");
        if (panel && getComputedStyle(panel).opacity !== "0") {
          const { left, top } = panel.getBoundingClientRect();
          const title = panel.querySelector("h2").textContent;
          const seen = (window.cardPositions[title] ??= []);
          const at = `${Math.round(left)},${Math.round(top)}`;
          if (seen.at(-1) !== at) seen.push(at);
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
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
    await page.waitForFunction(
      (title) => window.cardPositions[title],
      previewTitles.at(-1),
    );
    const positions = await page.evaluate(() => window.cardPositions);
    assert.deepEqual(Object.keys(positions), ["Start a project", ...previewTitles]);
    for (const [title, seen] of Object.entries(positions))
      assert.equal(seen.length, 1, `"${title}" card moved: ${seen.join(" -> ")}`);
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
  // The card must never cover what it points at, including full-width targets.
  await analysed.getByRole("button", { name: "Close tour" }).click();
  for (const width of [1400, 1100]) {
    await analysed.setViewportSize({ width, height: 850 });
    await analysed.getByRole("button", { name: "Quick guide" }).click();
    await analysed
      .getByRole("button", { name: "Start navigation tour" })
      .click();
    for (let step = 1; step <= 11; step++) {
      await analysed
        .locator(".navigation-tour-panel:not(.placing)", {
          hasText: `${step} of 11`,
        })
        .waitFor();
      const { title, overlap } = await analysed.evaluate(() => {
        const panel = document.querySelector(".navigation-tour-panel"),
          a = panel.getBoundingClientRect(),
          b = document
            .querySelector(".navigation-tour-spotlight")
            ?.getBoundingClientRect();
        return {
          title: panel.querySelector("h2").textContent,
          overlap:
            !b ||
            (a.left < b.right &&
              b.left < a.right &&
              a.top < b.bottom &&
              b.top < a.bottom),
        };
      });
      assert.equal(overlap, false, `"${title}" card covers its target at ${width}px`);
      await analysed
        .getByRole("dialog")
        .getByRole("button", { name: step === 11 ? "Done" : "Next" })
        .click();
    }
  }
  console.log("passed card clear of its target");
  await analysed.close();
} finally {
  await browser.close();
}
