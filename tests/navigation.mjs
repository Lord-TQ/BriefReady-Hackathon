import { chromium } from "playwright";

// The app asks its own questions instead of window.confirm. Tests agree to all
// of them, as they did when accepting native dialogs.
const launch = chromium.launch.bind(chromium);
chromium.launch = async (...options) => {
  const browser = await launch(...options);
  const open = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    const context = await open(o);
    await context.addInitScript(() =>
      new MutationObserver(() =>
        window.decline
          ? undefined
          : document.querySelector("[data-confirm]")?.click(),
      ).observe(document, { childList: true, subtree: true }),
    );
    return context;
  };
  browser.newPage = async (o) => (await browser.newContext(o)).newPage();
  return browser;
};

export async function nav(p, name) {
  // The drawer is still sliding shut right after a choice, so check its state.
  if (
    p.viewportSize().width <= 960 &&
    !(await p.locator(".chrome.revealed").count())
  )
    await p.getByRole("button", { name: "Toggle navigation" }).click();
  await p.locator(".rail").getByRole("button", { name, exact: true }).click();
}
const stages = {
  PRE: "Overview",
  MID: "Development",
  POST: "Maintenance",
  Insights: "Codebase",
};
export async function stageView(p, id) {
  if (id === "Client" || id === "Developer")
    return p.getByLabel("Workspace view").selectOption(id);
  return nav(p, stages[id] ?? id);
}
export const requestUrl = () =>
  new URL("/?view=request", process.env.TEST_URL || "http://127.0.0.1:4173/")
    .href;
