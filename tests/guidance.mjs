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

  await p.getByRole("button", { name: "+ New project" }).click();
  await p
    .getByLabel("Project name", { exact: true })
    .fill("Guidance walkthrough");
  await click("Create project");
  await p
    .getByRole("textbox", { name: "Client request" })
    .fill("Build a website. Add a contact form. No online payments.");
  await click("Analyse request");
  await p.locator(".register:visible").waitFor();
  await nav(p, "Project brief");
  await click("Save draft");
  await click("Load saved guidance");
  await p
    .locator("summary")
    .filter({ hasText: /Contact form · R/ })
    .click();
  await click("Share Email link option");
  await p.getByText(/Shared guidance record #/).waitFor();
  const invitation = p.waitForResponse((r) => r.url().endsWith("/invites"));
  await click("Create client invitation");
  const { token } = await (await invitation).json();
  await client.goto(base + "#invite=" + token);
  await click("Accept invitation", client);
  await click(/Technical option · Email link · pending/, client);
  await client.getByText(/Technical option only/).waitFor();
  await click("Approve", client);
  await p.getByText("Choose understanding checks", { exact: true }).click();
  await p
    .getByRole("checkbox", { name: /We understand:.*contact form/i })
    .check();
  await click("Share understanding checks");
  await p.getByText(/Understanding checks · pending/).waitFor();
  await click("Refresh activity", client);
  await click(/Understanding checks · pending/, client);
  await click("Correct with changes", client);
  await client
    .getByLabel("Client correction")
    .fill("Replace the contact form with an email link.");
  await click("Submit answers", client);
  await client.getByText("Response recorded.").waitFor();
  await click("Inbox");
  await p
    .getByRole("dialog")
    .getByRole("button", { name: /Understanding checks · answered/ })
    .click();
  await click("Review client corrections");
  assert.match(
    await p.getByLabel("Client follow-up").inputValue(),
    /Replace the contact form with an email link/,
  );
  await click("Compare requests");
  await p.locator(".delta:visible").first().waitFor();
  await p.getByText("Compare original and proposed briefs").click();
  await p.getByText(/Reconsider approval for affected work/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Guidance, separate assumption decision, recorded correction and replay passed.",
  );
} finally {
  await b.close();
}
