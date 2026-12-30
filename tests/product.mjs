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
    await p.getByText("Scanning saves a project snapshot on the server", { exact: false }).waitFor();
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
  const p = await browser.newPage({ viewport: { width: 390, height: 850 } });
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.message));
  await p.route("**/api/config", (route) =>
    route.fulfill({ json: { gemini: true } }),
  );
  const url = process.env.TEST_URL || "http://127.0.0.1:4173/";
  await p.goto(url);
  const click = (name) => p.getByRole("button", { name }).first().click();
  await click(/^Attach/);
  const input =
    "Client: I confirm the website.\nDeveloper: We should add search.\nमुझे लॉगिन चाहिए। मला वेबसाइट हवी आहे. Mujhe login chahiye. বাংলা ভাষা";
  await p.locator("dialog.import").evaluate((node, content) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([content], "notes.md", { type: "text/plain" }));
    node.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: transfer,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, input);
  const review = p.getByLabel("Review notes.md segment 1");
  await review.fill(input + " update");
  await p.getByText("Original extraction").click();
  await click(/I reviewed/);
  await click(/Analyse request/);
  await p.getByText(/Meeting notes/).click();
  await p.getByText("decision", { exact: true }).first().waitFor();
  assert.ok((await p.locator(".source").innerText()).includes("বাংলা"));
  await p
    .getByText(/Source revision/)
    .first()
    .waitFor();
  await click(/Edit request/);
  await p.getByRole("checkbox", { name: /Gemini review/ }).check();
  let calls = 0;
  await p.route("**/api/analyse", async (route) => {
    if (++calls === 1) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      return route.abort().catch(() => {});
    }
    await route.fulfill({
      status: 502,
      json: {
        error: "Retry this request",
        extractionDiagnostics: [
          {
            stage: "review",
            candidate: {
              index: 0,
              category: "Feature",
              value: "Payments",
              quote: "No payments",
            },
            issue: { message: "The quotation negates this requirement." },
            correction: "failed",
            withheld: true,
            needsHumanInterpretation: true,
            sourceLocations: [],
          },
        ],
      },
    });
  });
  await Promise.all([
    p.waitForRequest("**/api/analyse"),
    click(/Analyse request/),
  ]);
  await click("Cancel review");
  await p.getByText(/Review interrupted/).waitFor();
  await click(/Analyse request/);
  await p.getByText(/Extraction review/).click();
  await p.getByText(/Human review required/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Drop, correction, multilingual source, meeting, cancellation, retry and withheld evidence passed",
  );
} finally {
  await browser.close();
}
