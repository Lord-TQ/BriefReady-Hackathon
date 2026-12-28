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
  await click(/Mixed tasks/);
  if (process.env.LIVE_MIXED)
    await page.getByRole("checkbox", { name: /Gemini review/ }).check();
  await click(/Analyse request/);
  await page.locator(".replay-link,.warn").first().waitFor({ timeout: 130000 });
  if (!(await page.locator(".replay-link").count()))
    throw Error(await page.locator(".warn").first().innerText());
  await click(/Scope Replay/);
  await page
    .getByLabel("Client follow-up")
    .fill("my js  webite needs outlook login done and fix the slow checkout");
  if (process.env.LIVE_MIXED)
    await page.getByRole("checkbox", { name: /Gemini review/ }).check();
  await click(/Compare requests/);
  await page
    .locator(".delta,.composer .warn,.changes .warn")
    .first()
    .waitFor({ timeout: 130000 });
  console.log(await page.locator(".replay").innerText());
  const mixed = page.locator(".delta");
  assert.equal(await mixed.count(), 2);
  assert.match(
    await mixed
      .filter({ has: page.locator("h3", { hasText: /outlook/i }) })
      .innerText(),
    /Google/i,
  );
  assert.match(
    await mixed
      .filter({ has: page.locator("h3", { hasText: /checkout/i }) })
      .innerText(),
    /No checkout/i,
  );
  for (const item of await mixed.all()) {
    assert.ok(await item.getByText("Propose").isDisabled());
    await item.getByText("Ask client").click();
  }
  await click(/Preview reply/);
  const reply = await page.locator(".draft").innerText();
  console.log(reply);
  assert.match(reply, /alongside/i);
  assert.match(reply, /checkout/i);
  await click(/^Revision$/);
  assert.match(await page.locator(".draft").innerText(), /dashboard/i);
  await page.reload();
  // A client opens the link, answers, and the freelancer pastes the reply.
  await page
    .getByLabel("Client request")
    .fill("Build a modern website quickly");
  await click(/Analyse request/);
  await click(/Open brief/);
  // Answer beside the brief without leaving the page.
  const next = page.getByRole("complementary", { name: "Client questions" });
  const tap = (name) => next.getByRole("button", { name }).click();
  const field = (name) => page.getByLabel(name, { exact: true }).inputValue();
  await tap("Contact form");
  await tap("Book online");
  await tap(/Next/);
  assert.match(await field("Scope of work"), /Contact form\nBook online/);
  await tap("Not sure yet");
  await next.getByLabel("Your answer").fill("Like our menu, navy and cream");
  await next.getByLabel("Your answer").press("Enter");
  await next.getByText(/exact delivery date/).waitFor();
  await next.getByLabel("Your answer").fill("next month");
  await tap(/Next/);
  await next.getByText(/no exact calendar date/).waitFor();
  assert.equal(await field("Timeline"), "To be confirmed.");
  await next.getByLabel("Pick a date").fill("2027-03-12");
  await tap(/Next/);
  assert.equal(await field("Timeline"), "12 March 2027");
  await page.screenshot({ path: "test-results/fluid.png", fullPage: true });
  await tap("I will provide them");
  assert.match(await field("Responsibilities"), /Client will provide them/);
  await tap("Undo");
  assert.equal(await field("Responsibilities"), "To be confirmed.");
  await page.setViewportSize({ width: 375, height: 800 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await page.screenshot({ path: "test-results/fluid-mobile.png" });
  await page.setViewportSize({ width: 1400, height: 930 });
  await page.reload();
  await page
    .getByLabel("Client request")
    .fill("Build a modern website quickly");
  await click(/Analyse request/);
  await click(/Open brief/);
  await click(/^Questions/);
  await page.getByText("Client answering from somewhere else?").click();
  await click(/Copy client link/);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const client = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  client.on("pageerror", (e) => errors.push(e.message));
  await client.setViewportSize({ width: 375, height: 800 });
  await client.goto(link);
  await client.getByRole("button", { name: "Contact form" }).click();
  await client.getByRole("button", { name: "Book online" }).click();
  await client.locator("input[type=date]").fill("2027-03-12");
  await client.getByLabel(/website copy/).fill("I will provide them");
  assert.ok(
    await client.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await client.getByRole("button", { name: /Copy my answers/ }).click();
  await client.getByText(/Copied\. Now paste/).waitFor();
  await client.screenshot({ path: "test-results/client.png", fullPage: true });
  const answered = await client.evaluate(() => navigator.clipboard.readText());
  await client.close();
  await click(/Paste client reply/);
  await page.getByLabel("Client reply").fill(answered);
  await click(/Read answers/);
  await page.screenshot({ path: "test-results/answers.png", fullPage: true });
  await click(/Add 3 answers to brief/);
  await click(/^Brief$/);
  assert.match(
    await page.getByLabel("Scope of work").inputValue(),
    /Contact form\nBook online/,
  );
  assert.equal(await page.getByLabel("Timeline").inputValue(), "12 March 2027");
  await click(/Review analysis/);
  await page.locator(".claim").filter({ hasText: "Book online" }).click();
  assert.equal(await page.locator("mark").innerText(), "Book online");
  await click(/Edit request/);
  assert.equal(
    await page.getByLabel("Client request").inputValue(),
    "Build a modern website quickly",
  );
  await page.reload();
  await click(/Brand website/);
  if (process.env.LIVE_STYLE)
    await page.getByRole("checkbox", { name: /Gemini review/ }).check();
  await click(/Analyse request/);
  await page.locator(".replay-link,.warn").first().waitFor({ timeout: 130000 });
  if (!(await page.locator(".replay-link").count()))
    throw Error(await page.locator(".warn").first().innerText());
  await click(/Scope Replay/);
  await page
    .getByLabel("Client follow-up")
    .fill(
      "i kinda want a vintage look to it so that it suits the shoes im selling,",
    );
  if (process.env.LIVE_STYLE)
    await page.getByRole("checkbox", { name: /Gemini review/ }).check();
  await click(/Compare requests/);
  await page
    .locator(".delta,.composer .warn,.changes .warn")
    .first()
    .waitFor({ timeout: 130000 });
  if (!(await page.locator(".delta").count()))
    throw Error(await page.locator(".warn").first().innerText());
  console.log(await page.locator(".changes").innerText());
  assert.equal(await page.locator(".delta").count(), 2);
  assert.match(
    await page.locator(".delta h3").first().innerText(),
    /modern.*→.*vintage/i,
  );
  assert.match(
    await page.locator(".delta").last().innerText(),
    /Selling shoes/i,
  );
  for (const item of await page.locator(".delta").all()) {
    assert.ok(await item.getByText("Propose").isDisabled());
    await item.getByText("Ask client").click();
  }
  assert.match(await page.locator(".impact").innerText(), /showcase shoes/i);
  await page.reload();
  await click(/Try Scope Replay/);
  await page.locator(".delta").first().waitFor();
  const card = (i) => page.locator(".delta").nth(i);
  assert.match(await card(0).innerText(), /Reversal/);
  assert.ok(await card(3).getByText("Propose").isDisabled());
  await card(0).getByText("Propose").click();
  await page.screenshot({ path: "test-results/replay.png" });
  await card(1).getByText("Ask client").click();
  await card(2).getByText("Keep original").click();
  await card(3).getByText("Ask client").click();
  await click(/Preview reply/);
  await click(/Copy reply/);
  assert.match(
    await page.evaluate(() => navigator.clipboard.readText()),
    /payment provider/,
  );
  await click(/Back to brief/);
  assert.match(
    await page.getByLabel("Constraints & exclusions").inputValue(),
    /No online payments/,
  );
  await page.getByLabel("Budget", { exact: true }).fill("My custom edit");
  await click(/Scope Replay/);
  await click(/Back to brief/);
  assert.equal(
    await page.getByLabel("Budget", { exact: true }).inputValue(),
    "My custom edit",
  );
  if (process.env.LIVE_REPLAY) {
    await click(/Scope Replay/);
    page.once("dialog", (dialog) => dialog.accept());
    await click(/Edit follow-up/);
    await page
      .getByLabel("Client follow-up")
      .fill(
        "Please include online payments in the first release. Launch by 20 February 2027. Maybe add nutrition coaching.",
      );
    await page.getByRole("checkbox", { name: /Gemini review/ }).check();
    await click(/Compare requests/);
    await page.locator(".delta").first().waitFor({ timeout: 130000 });
    console.log(await page.locator(".changes").innerText());
    assert.match(await page.locator(".changes").innerText(), /Reversal/);
    assert.match(await page.locator(".impact").innerText(), /8 days earlier/);
    assert.ok(
      await page
        .locator(".delta")
        .filter({ hasText: /nutrition coaching/i })
        .getByText("Propose")
        .isDisabled(),
    );
  }
  await page.reload();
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
  await click(/Try Scope Replay/);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    375,
  );
  await page.reload();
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
