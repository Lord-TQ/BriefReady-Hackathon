import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
const executablePath =
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch(
  existsSync(executablePath) ? { executablePath } : {},
);
try {
  const page = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
    viewport: { width: 1400, height: 930 },
  });
  page.setDefaultTimeout(5500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
  const click = (name) => page.getByRole("button", { name }).first().click();
  await page.waitForSelector(".example");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "test-results/home.png" });
  const fixture = await browser.newPage();
  await fixture.setContent("<h1>Build a portfolio website.</h1>");
  const pdf = await fixture.pdf();
  const png = await fixture.screenshot();
  await fixture.close();
  await click(/Import file/);
  const choose = page.getByLabel("Choose file");
  await choose.setInputFiles({
    name: "request.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await page.getByLabel("Review segment 1").waitFor({ timeout: 15000 });
  await click(/I reviewed/);
  assert.match(
    await page.getByLabel("Client request").inputValue(),
    /portfolio/,
  );
  if (process.env.LIVE_GEMINI) {
    page.setDefaultTimeout(130000);
    await click(/Import file/);
    await choose.setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: png,
    });
    await click(/Send to Gemini/);
    await page.getByLabel("Review segment 1").waitFor({ timeout: 48000 });
    await click(/I reviewed/);
    assert.match(
      await page.getByLabel("Client request").inputValue(),
      /portfolio/i,
    );
    await page.getByText("Gemini review", { exact: true }).click();
    await click(/Analyse request/);
    await page.getByText(/Gemini \+ evidence checks/).waitFor();
    assert.match(await page.locator(".findings").innerText(), /portfolio/i);
    await page.reload();
    console.log(
      "Live Gemini screenshot transcription, extraction and verification passed.",
    );
  }
  await click(/Brand website/);
  await click(/Analyse request/);
  await page.locator(".claim").filter({ hasText: "modern" }).first().click();
  assert.ok(await page.locator("mark").count());
  await page.screenshot({ path: "test-results/analysis.png" });
  await click(/Flag as unclear/);
  await click(/Open brief/);
  await click(/Checklist/);
  assert.equal(await page.getByRole("checkbox").count(), 1);
  await page.locator(".tabs button").first().click();
  await page.getByLabel("Budget", { exact: true }).fill("Edited price");
  await click(/Copy brief/);
  const paste = () => page.evaluate(() => navigator.clipboard.readText());
  assert.match(await paste(), /user edited\)\r?\nEdited price/);
  await click(/Checklist/);
  await page.getByRole("checkbox").first().check();
  await click(/Copy checklist/);
  assert.match(await paste(), /\[x\]/);
  await click(/Questions/);
  await click(/Copy questions/);
  assert.match(await paste(), /buy online/);
  await click(/Markdown/);
  await click(/Request$/);
  await page.getByLabel("Client request").fill("changed");
  assert.equal(
    await page.getByRole("button", { name: /Analysis/ }).isDisabled(),
    true,
  );
  await page.reload();
  await page.setViewportSize({ width: 375, height: 830 });
  await click(/Login issue/);
  await click(/Analyse request/);
  await page.waitForSelector(".claim");
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    375,
  );
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
  await click(/Open brief/);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    375,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Desktop, mobile, edits, evidence, stale state and three clipboard outputs passed.",
  );
} finally {
  await browser.close();
}
