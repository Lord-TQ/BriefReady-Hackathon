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
  await click("+ New project");
  await p
    .getByLabel("Project name", { exact: true })
    .fill("Synthetic design review");
  await click("Update an app");
  await click("Create project");
  await p
    .getByRole("textbox", { name: "Client request" })
    .fill(
      "Build a website with a contact form. Budget is ₹25000. Need it ASAP.",
    );
  await click("Analyse request");
  await click("Resolve questions");
  await click("Send questions");
  await p.getByText(/Shared record #/).waitFor();
  const invitation = p.waitForResponse((r) => r.url().endsWith("/invites"));
  await click("Create client invitation");
  const { token } = await (await invitation).json();
  assert.ok(token);
  await client.goto(base + "#invite=" + token);
  await click("Accept invitation", client);
  await click(/questions · pending/, client);
  await client
    .getByRole("textbox", { name: /Answer:/ })
    .first()
    .fill("30 May 2027");
  await click("Review answers", client);
  await click("Submit answers", client);
  await client.getByText("Response recorded.").waitFor();
  await click("Refresh activity");
  await click(/questions · answered/);
  await click("Review matching answers");
  await click("Review project brief");
  await click("Request approval");
  await p.getByText(/scope · pending/).waitFor();
  await click("Refresh activity", client);
  await click(/scope · pending/, client);
  await click("Approve", client);
  await client.getByText(/scope · approved/).waitFor();
  await click("Refresh activity");
  await p.getByText(/scope · approved/).waitFor();
  assert.equal(await client.getByText("Codebase").count(), 0);
  await nav(p, "Codebase");
  const plan = p.locator(".insight-plan");
  const target = plan.getByLabel("Proposed review date");
  await target.fill("2027-06-03");
  const selection = plan.getByLabel("Choose a change");
  await selection.selectOption({ index: 1 });
  const decision = plan.getByLabel("Scope decision");
  await decision.selectOption("ask");
  assert.equal(await target.count(), 0);
  await click("Save project");
  await p.locator(".savestate").filter({ hasText: "Saved" }).waitFor();
  await p.reload();
  await nav(p, "Codebase");
  assert.equal(await decision.inputValue(), "ask");
  await selection.selectOption({ index: 0 });
  assert.equal(await target.inputValue(), "2027-06-03");
  await nav(p, "Change requests");
  await p.getByLabel("Client follow-up").fill("Add a product gallery.");
  await click("Compare requests");
  await p.getByRole("button", { name: "Propose", exact: true }).first().click();
  await click("Revision");
  await click("Request revision approval");
  await p.getByText(/Revision #.*pending/).waitFor();
  await click("Refresh activity", client);
  await client.getByText(/revision · pending/).waitFor();
  await client.getByText(/scope · approved/).waitFor();
  await nav(p, "Development");
  await p.getByLabel("Website address").fill("https://preview.example.org/");
  await click("Share website");
  await p.getByText(/Website shared/).waitFor();
  await click("Refresh activity", client);
  await click(/Website review · pending/, client);
  await client.route("https://preview.example.org/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "<h1>Example</h1>" }),
  );
  await click("Open website preview", client);
  await click("Annotate", client);
  const glass = client.getByLabel("Place on website");
  await glass.click({ position: { x: 40, y: 35 } });
  await client
    .getByPlaceholder("Describe the element or change")
    .fill("Increase title size");
  const line = client.locator(".reviewCanvas polyline");
  await glass.scrollIntoViewIfNeeded();
  const box = await glass.boundingBox();
  assert.ok(box);
  const draw = async () => {
    await client.mouse.move(box.x + 30, box.y + 100);
    await client.mouse.down();
    await client.mouse.move(box.x + 120, box.y + 160, { steps: 15 });
    await client.mouse.move(box.x + 160, box.y + 90, { steps: 10 });
    await client.mouse.up();
    assert.equal(await line.count(), 1);
    assert.equal(await client.locator(".reviewPin").count(), 1);
    assert.ok((await line.getAttribute("points")).split(" ").length >= 3);
  };
  await draw();
  await client
    .locator(".siteReview")
    .getByRole("button", { name: "Undo" })
    .click();
  assert.equal(await line.count(), 0);
  await draw();
  const stroke = await line.getAttribute("points");
  await click("Suggest move", client);
  await glass.click({ position: { x: 35, y: 65 } });
  await glass.click({ position: { x: 115, y: 80 } });
  await client
    .locator(".siteReview")
    .getByRole("button", { name: "Submit feedback" })
    .click();
  await client.getByText("Submitted to the project team.").waitFor();
  await click("Refresh activity");
  await click(/Website feedback #.*pending/);
  await p.getByText(/Increase title size.*Move from/s).waitFor();
  assert.equal(
    await p.locator(".sketchPreviews polyline").getAttribute("points"),
    stroke,
  );
  await click("Mark handled");
  await p.getByText(/Website feedback #.*handled/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Project creation, client invitation, questions, answers, saved scope, approval, revision, website annotations and feedback handling passed in isolated browser contexts",
  );
} finally {
  await b.close();
}
