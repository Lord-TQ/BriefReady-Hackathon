import "./navigation.mjs";
import { chromium } from "playwright";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
const b = await chromium.launch(
  existsSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    ? { channel: "msedge" }
    : {},
);
try {
  for (const width of [1440, 1280, 768, 390]) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    p.on("response", (r) => {
      if (!r.ok() && r.status() >= 400)
        errors.push(r.status() + " " + new URL(r.url()).pathname);
    });
    p.on("dialog", (d) => d.accept());
    p.setDefaultTimeout(5000);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const fits = async (label) => {
      const gap = await p.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert.ok(gap === 0, width + " " + label + " overflow " + gap);
    };
    await p.goto(process.env.TEST_URL || "http://127.0.0.1:4173/");
    await p.locator(".board").waitFor();
    await fits("dashboard");
    await click("Start walkthrough");
    await fits("intake");
    await click("Analyse request");
    await p.locator(".register:visible").waitFor();
    await fits("analysis");
    await click("2 Clarify");
    await click("Budget is ₹30000");
    await click("Next");
    await fits("decisions");
    await click("3 Brief");
    await click("Simulate approval");
    await p.getByText(/Demo approval recorded/).waitFor();
    await fits("brief");
    if (width === 1440) {
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        click("Markdown"),
      ]);
      const md = readFileSync(await download.path(), "utf8");
      assert.match(md, /Juniper Studio/);
      assert.match(md, /30000/);
      const bytes = await p.pdf({ format: "A4" });
      mkdirSync("test-results", { recursive: true });
      writeFileSync("test-results/Juniper-report.md", md);
      writeFileSync("test-results/Juniper-report.pdf", bytes);
      const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise;
      let all = "";
      for (let n = 1; n <= pdf.numPages; n++) {
        const pageText = (await (await pdf.getPage(n)).getTextContent()).items
          .map((i) => i.str)
          .join(" ");
        assert.ok(pageText.trim(), "Blank report page " + n);
        all += pageText;
      }
      assert.match(all, /Juniper Studio/);
      assert.match(all, /30000/);
      assert.doesNotMatch(all, /Dashboard|Quick guide/);
    }
    await click("4 Handoff");
    await p.getByText("Handoff status").waitFor();
    await fits("handoff");
    await click("5 Review");
    await click("Open website preview");
    const modal = p.getByRole("dialog");
    await modal.getByText("Olive", { exact: true }).click();
    await modal.getByText("Contact", { exact: true }).click();
    await modal.getByLabel("Demo enquiry").fill("Is this available?");
    await click("Preview enquiry");
    await modal.getByText(/Demo confirmation/).waitFor();
    await p.keyboard.press("Escape");
    await click("Use demo payment request");
    await click("Open Scope Replay");
    await click("Compare requests");
    await p.getByText("Compare original and proposed briefs").click();
    await fits("comparison");
    await click("6 Support");
    await click("Use demo bug report");
    await click("Start new cycle");
    assert.match(
      await p.getByLabel("Client request").last().inputValue(),
      /Safari/,
    );
    await click("Analyse request");
    await p.locator(".register:visible").waitFor();
    await click("Previous project");
    await click("Restart");
    await p.getByText("Two sources to review").waitFor();
    assert.deepEqual(errors, []);
    console.log(width, "walkthrough passed");
    await p.close();
  }
} finally {
  await b.close();
}
