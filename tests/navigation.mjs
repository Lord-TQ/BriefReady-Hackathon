export async function nav(p, name) {
  if (!(await p.locator(".rail").isVisible()))
    await p.getByRole("button", { name: "Toggle navigation" }).click();
  await p.locator(".rail").getByRole("button", { name, exact: true }).click();
}
export async function stageView(p, id) {
  if (id === "Client" || id === "Developer")
    return p.getByLabel("Workspace view").selectOption(id);
  if (id === "Insights") return nav(p, "Codebase");
  return p
    .locator(".stagebar")
    .getByRole("button", { name: new RegExp(id) })
    .click();
}
export const requestUrl = () =>
  new URL("/?view=request", process.env.TEST_URL || "http://127.0.0.1:4173/")
    .href;
