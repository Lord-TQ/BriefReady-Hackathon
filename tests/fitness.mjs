import { requestUrl, nav, stageView } from "./navigation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { existsSync, writeFileSync, mkdirSync } from "node:fs";
export const request =
  "Hi, we're launching a fitness startup and need a mobile application for Android and iOS. Users should be able to register, track workouts and book personal trainers. We were considering AI-generated diet plans, but that's not confirmed yet. Don't include online payments in the first release. Our initial budget was ₹1,50,000, but finance has now approved ₹1,20,000 instead. We need a working prototype by 10 February 2027 and the final application by 28 February 2027. Our team will provide the branding assets and workout videos. You will handle development and deployment. The application should be fast, scalable, secure and extremely easy to use. We haven't decided whether trainers need a separate dashboard.";
const executablePath =
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch(
  existsSync(executablePath) ? { executablePath } : {},
);
try {
  const page = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page.setDefaultTimeout(10000);
  await page.goto(requestUrl());
  await page.getByLabel("Client request").fill(request);
  await page.getByRole("checkbox", { name: /Gemini review/ }).check();
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/analyse"),
    { timeout: 130000 },
  );
  await page.getByText("Analyse request", { exact: true }).click();
  const r = await response;
  const data = await r.json();
  if (!r.ok()) throw Error(data.error);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/fitness.json", JSON.stringify(data, null, 2));
  console.log(data.labels, data.warnings);
  for (const c of data.claims)
    console.log(
      c.status,
      c.category,
      c.value,
      c.evidence.map((e) => e.quote),
    );
  await page.getByText("Open brief", { exact: true }).click();
  const outputs = [];
  for (const [i, name] of ["brief", "checklist", "questions"].entries()) {
    await page.locator(".tabs button").nth(i).click();
    await page.getByText("Copy " + name, { exact: true }).click();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    console.log(text);
    outputs.push(text);
  }
  const [brief, checklist, questions] = outputs;
  assert.equal(data.mode, "Gemini + evidence checks");
  assert.equal(data.source, request);
  for (const c of data.claims) {
    if (c.status === "Missing") continue;
    assert.ok(c.evidence.length);
    for (const e of c.evidence)
      assert.equal(Array.from(request).slice(e.start, e.end).join(""), e.quote);
  }
  const [agreed, pending] = brief.split("## Unresolved decisions");
  assert.match(agreed, /₹1,20,000/);
  assert.doesNotMatch(brief, /₹1,50,000/);
  assert.match(agreed, /prototype[^\n]*10 February 2027/i);
  assert.match(agreed, /final[^\n]*28 February 2027/i);
  assert.match(agreed, /don't include online payments in the first release/i);
  assert.match(agreed, /branding assets/i);
  assert.match(agreed, /workout videos/i);
  assert.match(agreed, /development and deployment/i);
  for (const term of [
    /android/i,
    /iOS/,
    /register|registration/i,
    /workout/i,
    /book/i,
    /prototype/i,
  ])
    assert.match(checklist, term);
  assert.doesNotMatch(checklist, /payment|diet|dashboard|budget/i);
  for (const term of [
    /diet/i,
    /dashboard/i,
    /fast/i,
    /scalable/i,
    /secure/i,
    /easy to use/i,
  ]) {
    assert.match(pending, term);
    assert.doesNotMatch(agreed, term);
  }
  assert.match(questions, /diet/i);
  assert.match(questions, /dashboard/i);
  assert.doesNotMatch(
    questions,
    /which delivery date|budget|payment provider/i,
  );
  assert.ok(questions.trim().split("\n").length <= 5);
  console.log("Fitness scenario passed with Gemini review.");
} finally {
  await browser.close();
}
