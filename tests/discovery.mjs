import { nav } from "./navigation.mjs";
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
const b = await chromium.launch(
  existsSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    ? { channel: "msedge" }
    : {},
);
try {
  const base = process.env.TEST_URL || "http://127.0.0.1:4173/";
  const p = await b.newPage(),
    client = await b.newPage();
  const errors = [];
  for (const q of [p, client]) {
    q.on("pageerror", (e) => errors.push(e.message));
    q.on("dialog", (d) => d.accept());
    q.on("response", (r) => {
      if (r.status() >= 400)
        errors.push(r.status() + " " + new URL(r.url()).pathname);
    });
    q.setDefaultTimeout(5500);
  }
  const click = (name, q = p) =>
    q.getByRole("button", { name, exact: typeof name === "string" }).click();
  await p.goto(base);

  const capture = async (q, locator, name) => {
    assert.equal(
      await q.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      0,
    );
    await locator.screenshot({ path: "test-results/" + name + ".png" });
  };
  await capture(p, p.locator(".heroArt"), "Juniper");
  await click("Start live Juniper");
  await click("Share");
  const invite = p.waitForResponse((r) => r.url().endsWith("/invites"));
  await click("Invite client");
  const { token } = await (await invite).json();
  await click("Cancel");
  await client.goto(base + "#invite=" + token);
  await click("Accept invitation", client);
  async function request(label, title) {
    await click(label, client);
    await click("Submit request", client);
    await client.getByRole("button", { name: title }).waitFor();
  }
  await request("Clothing site", /Client request · pending/);
  await click("Inbox");
  await click(/Client request · pending/);
  await click("Use request");
  assert.match(
    await p.getByRole("textbox", { name: "Client request" }).inputValue(),
    /30000/,
  );
  await click("Analyse request");
  await click("Resolve questions");
  await p.getByLabel(/Share budget choices/).check();
  await click("Send questions");
  await p.getByText(/Shared record #/).waitFor();
  await click("Refresh activity", client);
  await click(/questions · pending/, client);
  await client.locator(".discovery").waitFor();
  await click("INR 30000", client);
  await client.setViewportSize({ width: 390, height: 850 });
  await capture(client, client.locator(".discovery"), "MobileQuiz");
  await client.setViewportSize({ width: 1280, height: 850 });
  await capture(client, client.locator(".discovery"), "Quiz");
  await client
    .getByRole("textbox", { name: /Answer:/ })
    .fill("Budget is ₹30000.");
  await click("Review answers", client);
  await click("Previous", client);
  await click("Review answers", client);
  await click("Submit answers", client);
  await client.getByText("Response recorded.").waitFor();
  await client.getByText("Explore website designs", { exact: true }).click();
  const selectors = client.locator(".catalogue button[aria-pressed]");
  assert.equal(await selectors.count(), 17);
  for (const item of await selectors.all()) {
    await item.click();
    assert.equal(await item.getAttribute("aria-pressed"), "true");
    await click("Next scene", client);
    assert.ok(
      (await client.locator(".sampleSite").evaluate((e) => e.scrollTop)) > 0,
    );
  }
  await click("Parallax", client);
  await click("Next scene", client);
  assert.ok(
    (await client.locator(".sampleSite").evaluate((e) => e.scrollTop)) > 0,
  );
  await click("E-commerce", client);
  await capture(client, client.locator(".catalogue"), "Design");
  await client.setViewportSize({ width: 390, height: 844 });
  await capture(client, client.locator(".catalogue"), "MobileDesign");
  await click("Submit preferences", client);
  await client.getByText(/Design sent/).waitFor();
  await client.reload();
  await click(/Website design preferences · pending/, client);
  await client
    .getByText("E-commerce · Parallax", { exact: true })
    .first()
    .waitFor();
  await click("Refresh activity");
  await click(/questions · answered/);
  await click("Review matching answers");
  await click("Review project brief");
  await click(/Website design preferences · pending/);
  await click("Include design in scope");
  await click("Request approval");
  await p.getByText(/scope · pending/).waitFor();
  async function review(pattern) {
    await click("Refresh activity", client);
    await click(pattern, client);
  }
  async function accept() {
    await click("Approve", client);
    await client.getByText("Response recorded.").waitFor();
  }
  await review(/scope · pending/);
  await client.getByText(/Design request #.*E-commerce/).waitFor();
  await click("Yes, this is correct", client);
  await accept();
  await nav(p, "Codebase");
  await click("Dependencies");
  await p.locator(".graph-plane button").first().click();
  await click("Zoom in");
  await capture(p, p.locator(".graph-frame"), "Dependencies");
  await nav(p, "Development");
  await p.getByText("Share milestone update").click();
  await p.getByLabel("Milestone name").fill("Storefront");
  await p.getByRole("slider").fill("40");
  await p.getByLabel("What changed?").fill("Collection page ready");
  await click("Send milestone for review");
  await p.getByText(/Shared #/).waitFor();
  await review(/Storefront · 40% · pending/);
  await accept();
  await click(/Update #/);
  await p.getByRole("slider").fill("75");
  await p.getByLabel("What changed?").fill("Ready for feedback");
  await click("Send milestone for review");
  await p
    .getByText(/Storefront · 75% · pending/)
    .first()
    .waitFor();
  await click("Share Collection preview");
  await p
    .getByText(/Collection · pending/)
    .first()
    .waitFor();
  await review(/Collection · pending/);
  await click("Next look", client);
  await request("Online payments", /Modification request · pending/);
  await click("Inbox");
  await p
    .locator("dialog")
    .getByRole("button", { name: /Modification request · pending/ })
    .click();
  await click("Use request");
  assert.match(
    await p.getByLabel("Client follow-up").inputValue(),
    /online payments/,
  );
  await click("Compare requests");
  await p.getByRole("button", { name: "Propose", exact: true }).first().click();
  await click("Revision");
  await click("Request revision approval");
  await p.getByText(/Revision #.*pending/).waitFor();
  await review(/revision · pending/);
  await client.getByText(/Design request #.*E-commerce/).waitFor();
  await accept();
  await nav(p, "Development");
  await click("Share Payments preview");
  await p
    .getByText(/Payments · pending/)
    .first()
    .waitFor();
  await review(/Payments · pending/);
  await click("Simulate online payment", client);
  await client.getByText(/No money charged/).waitFor();
  await accept();
  await request("Safari issue", /Bug report · pending/);
  await nav(p, "Maintenance");
  await p.getByLabel("Request type").selectOption("Bug report");
  await click(/Bug report · pending/);
  await click("Use request");
  const original = p.url();
  await click("Start new cycle");
  await p.waitForURL((u) => u.href !== original);
  await p.reload();
  await p.getByRole("button", { name: "Previous project" }).waitFor();
  assert.match(
    await p.getByRole("textbox", { name: "Client request" }).inputValue(),
    /Safari/,
  );
  await click("Previous project");
  await nav(p, "Maintenance");
  await p.getByRole("button", { name: /Bug report 1/ }).waitFor();
  await nav(p, "Development");
  await p
    .getByText(/Storefront · 40% · approved/)
    .first()
    .waitFor();
  await p
    .getByText(/Payments · approved/)
    .first()
    .waitFor();
  assert.deepEqual(errors, []);
  console.log("Live Juniper review and linked maintenance passed");
} finally {
  await b.close();
}
