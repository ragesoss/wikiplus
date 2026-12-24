import { expect, type Page } from "@playwright/test";

/**
 * Publishes a note from the open curate window and closes the window. The save fails after that, and after
 * `meanwhile`. Returns the message about it. Nothing gets to the server.
 */
export async function loseNote(page: Page, meanwhile = async () => {}) {
  let fail!: () => void;
  const failing = new Promise<void>((resolve) => (fail = resolve));
  await page.route("**/topic/**", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await failing;
    return route.abort();
  });
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Context note/).fill("A note.");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: /Publish/ }).click();
  await dialog.getByText("Cancel").click();
  await meanwhile();
  fail();
  const message = page.getByRole("region", { name: "Status message" });
  await expect(message).toContainText("Your note wasn't saved.");
  return message;
}
