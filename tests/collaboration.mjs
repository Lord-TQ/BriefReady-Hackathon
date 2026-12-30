import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { nav } from "./navigation.mjs";
const b = await chromium.launch(
  existsSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")
    ? { channel: "msedge" }
    : {},
);
const base = process.env.TEST_URL || "http://127.0.0.1:4173/";
const errors = [];
async function page(width) {
  const p = await b.newPage({ viewport: { width, height: 900 } });
  p.setDefaultTimeout(6500);
  p.on("dialog", (d) => d.accept());
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
}
const click = (p, name) =>
  p.getByRole("button", { name, exact: typeof name === "string" }).click();
const input = (p) => p.getByRole("textbox", { name: "Client request" });
async function shot(p, name) {
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    0,
  );
  await p.screenshot({ path: "test-results/" + name + ".png" });
}
try {
  const owner = await page(1366),
    dev = await page(768),
    client = await page(390),
    stranger = await page(1280);
  await owner.goto(base + "?view=request");
  await input(owner).fill(
    "Build a website with a contact form. Budget is ₹25000. Need it ASAP.",
  );
  await click(owner, "Manage");
  await owner
    .getByLabel("Project name", { exact: true })
    .fill("Florist collaboration");
  await click(owner, "Rename draft");
  await click(owner, "Save project");
  await owner.getByText(/Saved · v1/).waitFor();
  const id = owner.url().split("#project=")[1];
  assert.ok(id);
  await owner.reload();
  await owner.getByText(/Saved · v1/).waitFor();
  assert.match(await input(owner).inputValue(), /contact form/);
  await click(owner, "Share");
  await shot(owner, "Owner");
  for (const [p, role] of [
    [dev, "developer"],
    [client, "client"],
  ]) {
    const r = owner.waitForResponse(
      (r) => r.url().endsWith("/invites") && r.request().method() === "POST",
    );
    await click(owner, "Invite " + role);
    const { token } = await (await r).json();
    const url = base + "#invite=" + token;
    await p.goto(url);
    await click(p, "Accept invitation");
    if (role === "developer") {
      await p.getByText(/Saved · v1/).waitFor();
      assert.equal(
        await p.getByRole("button", { name: "Share", exact: true }).count(),
        0,
      );
    } else {
      await p.getByLabel("New request").waitFor();
      await stranger.goto(url);
      await click(stranger, "Accept invitation");
      await stranger.getByText(/expired or was already used/).waitFor();
    }
  }
  console.log("Restore, roles and used invitations passed");
  await click(owner, "Close");
  const endpoint = base + "api/projects/" + id;
  assert.equal(
    (await client.request.get(endpoint + "/readiness")).status(),
    403,
  );
  assert.equal((await dev.request.get(endpoint + "/people")).status(), 403);
  assert.equal((await stranger.request.get(endpoint)).status(), 404);
  await client.getByLabel("Request type").selectOption("bug");
  await client.getByLabel("New request").fill("The form fails on Safari.");
  await click(client, "Submit request");
  await client.getByText("Request submitted.").waitFor();
  await click(dev, "Inbox");
  await click(dev, /Bug report · pending/);
  await dev.getByText("The form fails on Safari.").waitFor();
  await shot(dev, "Developer");
  await click(dev, "Mark handled");
  await dev.getByText(/Bug report · handled/).waitFor();
  await click(dev, "Close");
  await click(dev, "Analyse request");
  await click(dev, "Resolve questions");
  await dev.getByText(/Choose questions ·/).click();
  await dev
    .locator(".share:visible details input[type=checkbox]")
    .first()
    .check();
  await click(dev, "Send questions");
  await dev.getByText(/Shared record #/).waitFor();
  await click(client, "Refresh activity");
  await click(client, /questions · pending/);
  await client.getByRole("textbox", { name: /Answer:/ }).waitFor();
  assert.equal(
    await client.getByRole("textbox", { name: /Answer:/ }).count(),
    1,
  );
  await client.getByRole("textbox", { name: /Answer:/ }).fill("30 May 2027");
  await shot(client, "Client");
  await click(client, "Review answers");
  await click(client, "Submit answers");
  await client.getByText("Response recorded.").waitFor();
  await click(dev, "Refresh activity");
  await click(dev, /questions · answered/);
  await dev
    .getByText(/30 May 2027/)
    .first()
    .waitFor();
  await click(dev, "Review project brief");
  await click(dev, "Request approval");
  await dev.getByText(/scope · pending/).waitFor();
  await click(client, "Refresh activity");
  await click(client, /scope · pending/);
  await click(client, "Approve");
  await client.getByText(/scope · approved/).waitFor();
  await dev.getByText("Ask for a decision").click();
  await dev.getByLabel("Assumption to approve").fill("Use blue buttons");
  await click(dev, "Request decision");
  await dev.getByText(/assumption · pending/).waitFor();
  await click(client, "Refresh activity");
  await click(client, /assumption · pending/);
  await client.getByLabel("Review comment").fill("Please use green.");
  await click(client, "Request changes");
  await client.getByText(/assumption · rejected/).waitFor();
  await click(dev, "Refresh activity");
  await click(dev, /assumption · rejected/);
  await dev.getByText("Please use green.").waitFor();
  await nav(dev, "Codebase");
  await click(dev, "Readiness");
  await dev.getByText(/Approved scope #/).waitFor();
  await shot(dev, "Readiness");
  await input(owner).fill("Keep these unsaved edits");
  await click(owner, "Save project");
  await owner.getByText(/another tab/).waitFor();
  assert.equal(await input(owner).inputValue(), "Keep these unsaved edits");
  await click(owner, "Save as new project");
  await owner.getByText(/Saved · v1/).waitFor();
  await owner.waitForFunction((id) => !location.hash.endsWith(id), id);
  assert.notEqual(
    (await (await dev.request.get(endpoint)).json()).state.source,
    "Keep these unsaved edits",
  );
  await click(owner, "Manage");
  await click(owner, "Delete project");
  await owner.getByRole("button", { name: "Load saved projects" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Three browser workspaces, permissions, inbox, assignment, answers, approvals, readiness, conflict recovery and deletion passed",
  );
} finally {
  await b.close();
}
