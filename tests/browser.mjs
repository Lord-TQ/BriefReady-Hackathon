import { chromium } from "playwright";
import { existsSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
const executablePath =
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({
  ...(existsSync(executablePath) && { executablePath }),
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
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
  // Booking online raises its own decision.
  await next.getByText(/rules for availability/).waitFor();
  await next.getByLabel("Your answer").fill("Cancel up to a day before");
  await next.getByLabel("Your answer").press("Enter");
  // Payment holds up the booking work too, so it comes before style.
  await next.getByText(/customers pay for a booking/).waitFor();
  await next.getByLabel("Your answer").fill("They pay at the counter");
  await next.getByLabel("Your answer").press("Enter");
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
  await fixture.setContent(
    '<p>Budget ₹40,000.</p><div style="break-before:page"><img style="width:400px" src="data:image/png;base64,' +
      png.toString("base64") +
      '"></div>',
  );
  const mixedPdf = await fixture.pdf();
  await fixture.close();
  await page.getByLabel("Client request").fill("See the attached brief.");
  await page.getByText(/This request refers to an attachment/).waitFor();
  await click(/^Clear$/);
  await click(/^Attach/);
  const choose = page.getByLabel("Choose files");
  await choose.setInputFiles({
    name: "request.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await page
    .getByLabel("Review request.pdf segment 1")
    .waitFor({ timeout: 15000 });
  await click(/I reviewed/);
  assert.match(
    await page.getByLabel("Client request").inputValue(),
    /portfolio/,
  );
  await click(/Analyse request/);
  await page.getByRole("heading", { name: "Scope analysis" }).waitFor();
  await click(/Edit request/);
  await click(/^Clear$/);
  await click(/^Attach/);
  await page.getByLabel("Choose files").setInputFiles({
    name: "replacement.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await page.getByLabel("Review replacement.pdf segment 1").waitFor();
  await click(/I reviewed/);
  await page.getByText(/Previous results are out of date/).waitFor();
  await click(/Restore previous request/);
  await click(/^(?:2 )?Analysis$/);
  assert.match(await page.locator(".original").innerText(), /request\.pdf/);
  await click(/Edit request/);
  const scanned = await browser.newPage();
  await scanned.route("**/api/config", (route) =>
    route.fulfill({ json: { gemini: true } }),
  );
  await scanned.route("**/api/transcribe", (route) => {
    assert.equal(route.request().headers()["x-upload-consent"], "yes");
    return route.fulfill({
      json: [
        { location: 1, text: "Budget ₹99,000." },
        { location: 2, text: "Build a portfolio website." },
      ],
    });
  });
  await scanned.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
  await scanned
    .getByRole("button", { name: "Attach audio, image, video or document" })
    .click();
  await scanned.getByLabel("Choose files").setInputFiles({
    name: "mixed.pdf",
    mimeType: "application/pdf",
    buffer: mixedPdf,
  });
  await scanned.getByText(/No selectable text on pages 2/).waitFor();
  await scanned.getByRole("button", { name: /Send to Gemini/ }).click();
  assert.equal(
    await scanned.getByLabel("Review mixed.pdf segment 1").inputValue(),
    "Budget ₹40,000.",
  );
  assert.equal(
    await scanned.getByLabel("Review mixed.pdf segment 2").inputValue(),
    "Build a portfolio website.",
  );
  await scanned.close();
  const videoPage = await browser.newPage();
  await videoPage.route("**/api/config", (route) =>
    route.fulfill({ json: { gemini: true } }),
  );
  await videoPage.route("**/api/transcribe", (route) => {
    assert.equal(route.request().headers()["content-type"], "video/mp4");
    assert.equal(route.request().headers()["x-upload-consent"], "yes");
    return route.fulfill({
      json: [
        { location: 0, channel: "speech", text: "Build a website." },
        { location: 2, channel: "frame-text", text: "No checkout." },
      ],
    });
  });
  await videoPage.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
  await videoPage
    .getByRole("button", { name: /Attach audio, image, video/ })
    .click();
  await videoPage.getByLabel("Choose files").setInputFiles({
    name: "walkthrough.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("mock mp4"),
  });
  await videoPage.locator("video").waitFor();
  await videoPage.getByRole("button", { name: /Send to Gemini/ }).click();
  await videoPage.getByText("0:02 · Frame text", { exact: true }).waitFor();
  await videoPage.getByRole("button", { name: /I reviewed/ }).click();
  assert.match(
    await videoPage.getByLabel("Client request").inputValue(),
    /Build a website\.\nNo checkout\./,
  );
  await videoPage.close();
  // Typed text, a Word brief, a voice note and a screenshot in one request.
  // Transcription is mocked, so this runs without a key.
  const brief = {
    name: "brief.docx",
    mimeType: "",
    buffer: readFileSync(new URL("fixtures/brief.docx", import.meta.url)),
  };
  const mixedPage = await browser.newPage({
    viewport: { width: 1400, height: 930 },
  });
  mixedPage.setDefaultTimeout(8000);
  mixedPage.on("pageerror", (e) => errors.push(e.message));
  const sent = [];
  await mixedPage.route("**/api/config", (route) =>
    route.fulfill({ json: { gemini: true } }),
  );
  await mixedPage.route("**/api/transcribe", (route) => {
    const type = route.request().headers()["content-type"];
    sent.push(type);
    if (type === "image/webp")
      return route.fulfill({
        status: 422,
        json: { error: "No words found in this file." },
      });
    return route.fulfill({
      json:
        type === "audio/mp4"
          ? [
              { location: 0, text: "Hi 👋 it's Priya." },
              { location: 65, text: "Please add a photo gallery." },
            ]
          : [{ location: 40, text: "I will supply the photos." }],
    });
  });
  await mixedPage.goto(page.url());
  const press = (name) =>
    mixedPage.getByRole("button", { name }).first().click();
  await mixedPage
    .getByLabel("Client request")
    .fill("Build a website for my salon.");
  await press("Attach audio, image, video or document");
  const picker = mixedPage.getByLabel("Choose files");
  await picker.setInputFiles([
    brief,
    { name: "memo.m4a", mimeType: "audio/x-m4a", buffer: Buffer.from("a") },
    { name: "chat.png", mimeType: "image/png", buffer: png },
    { name: "mood.webp", mimeType: "image/webp", buffer: Buffer.from("a") },
  ]);
  const word = mixedPage.getByLabel("Review brief.docx segment 1");
  await word.waitFor();
  assert.equal(await word.inputValue(), "Website brief");
  assert.match(
    await mixedPage.getByLabel("Review brief.docx segment 6").inputValue(),
    /^Launch \| 12 March 2027$/,
  );
  assert.deepEqual(sent, []);
  // A full list blocks recording, so a voice note is never thrown away.
  assert.ok(
    await mixedPage.getByRole("button", { name: /Record/ }).isDisabled(),
  );
  const addButton = mixedPage.getByRole("button", { name: /I reviewed/ });
  assert.ok(await addButton.isDisabled());
  await press("Send 3 files to Gemini for transcription");
  await mixedPage.getByText("No words found in this file.").waitFor();
  assert.deepEqual(sent, ["audio/mp4", "image/png", "image/webp"]);
  // One sentence takes one line, not a tall box.
  const line = mixedPage.getByLabel("Review memo.m4a segment 1");
  assert.ok((await line.boundingBox()).height < 50);
  await line.fill("A longer correction. ".repeat(12).trim());
  assert.ok((await line.boundingBox()).height > 60);
  await line.fill("Hi 👋 it's Priya.");
  // A file that failed is never dropped silently.
  assert.ok(await addButton.isDisabled());
  await press("Remove mood.webp");
  await mixedPage.screenshot({ path: "test-results/attachments.png" });
  await addButton.click();
  assert.match(
    await mixedPage.getByLabel("Client request").inputValue(),
    /^Build a website for my salon\.\nWebsite brief\n[^]*gallery\.\nI will supply the photos\.$/,
  );
  await press(/Analyse request/);
  const found = (text) =>
    mixedPage.locator(".claim").filter({ hasText: text }).first().innerText();
  assert.match(await found("photo gallery"), /memo\.m4a · 1:05/);
  assert.match(await found("contact form"), /brief\.docx/);
  assert.match(await found("supply the photos"), /chat\.png · Image · ~40%/);
  await mixedPage
    .locator(".claim")
    .filter({ hasText: "photo gallery" })
    .first()
    .click();
  assert.match(await mixedPage.locator("mark").innerText(), /photo gallery/);
  await mixedPage.screenshot({ path: "test-results/attachments-analysis.png" });
  // The follow-up accepts attachments too.
  await press(/Scope Replay/);
  await press(/^Attach/);
  await mixedPage.getByLabel("Choose files").setInputFiles({
    name: "follow-up.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Please include online payments."),
  });
  await press(/I reviewed/);
  await press(/Compare requests/);
  assert.match(
    await mixedPage.locator(".delta").first().innerText(),
    /online payments/i,
  );
  // Firefox clears the recorder's type when it stops. Recording still works.
  await mixedPage.addInitScript(() => {
    const { get } = Object.getOwnPropertyDescriptor(
      MediaRecorder.prototype,
      "mimeType",
    );
    Object.defineProperty(MediaRecorder.prototype, "mimeType", {
      get() {
        return this.state === "inactive" ? "" : get.call(this);
      },
    });
  });
  await mixedPage.reload();
  await press(/^Attach/);
  mixedPage.once("dialog", (dialog) => dialog.accept());
  await press(/Record/);
  await mixedPage.waitForTimeout(800);
  await press(/Stop recording/);
  await press("Send to Gemini for transcription");
  await mixedPage.getByLabel("Review Voice note segment 1").waitFor();
  assert.equal(sent.at(-1), "audio/webm");
  await mixedPage.close();
  // Without a key, only documents are offered.
  const offline = await browser.newPage({
    viewport: { width: 375, height: 800 },
  });
  offline.setDefaultTimeout(8000);
  offline.on("pageerror", (e) => errors.push(e.message));
  await offline.route("**/api/config", (route) =>
    route.fulfill({ json: { gemini: false } }),
  );
  await offline.goto(page.url());
  await offline.getByRole("button", { name: "Attach document" }).click();
  await offline
    .getByLabel("Choose files")
    .setInputFiles([brief, { name: "chat.png", mimeType: "", buffer: png }]);
  await offline.getByLabel("Review brief.docx segment 1").waitFor();
  await offline.getByText("need a Gemini key on the server").last().waitFor();
  assert.equal(await offline.getByText(/Send to Gemini/).count(), 0);
  assert.ok(
    await offline.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  await offline.screenshot({ path: "test-results/attachments-mobile.png" });
  await offline.close();
  if (process.env.LIVE_GEMINI) {
    page.setDefaultTimeout(130000);
    await click(/^Clear$/);
    await click(/^Attach/);
    await choose.setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: png,
    });
    await click(/Send to Gemini/);
    await page
      .getByLabel("Review test.png segment 1")
      .waitFor({ timeout: 48000 });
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
