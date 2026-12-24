import { devices, expect, test, type Locator } from "@playwright/test";
import { signIn } from "./auth";
import { loseNote } from "./lose-note";
import { applyStub } from "./screenshots/catalog";

// A note that couldn't be saved is told on whatever page the reader is on by then, and the message hides nothing
// there (docs/TOPIC_PAGE_DESIGN.md, "Status message"; AC39, AC40). It takes the real router, because a save goes on
// while the next page opens. On a phone the message spans the bottom of the window.

const { viewport, isMobile, hasTouch, userAgent } = devices["iPhone 13"];
test.use({ viewport, isMobile, hasTouch, userAgent });

/** Nothing covers the middle of the control. */
const expectInReach = (control: Locator) =>
  expect
    .poll(() =>
      control.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        const hit = document.elementFromPoint(x + width / 2, y + height / 2);
        return el.contains(hit);
      }),
    )
    .toBe(true);

test("a lost note is told on the next page, and on the one after it", async ({
  page,
  baseURL,
}) => {
  await signIn(page, baseURL);
  await applyStub(page, "suggestions");
  await page.goto("/topic/Cellular%20respiration/");
  await page
    .getByRole("button", { name: /^Curate this clip/ })
    .first()
    .click();
  const message = await loseNote(page, async () => {
    await page.getByRole("link", { name: "wiki+" }).first().click();
    await expect(page.getByText("Latest curation")).toBeVisible();
  });
  const last = page.getByRole("contentinfo").locator("a, button").last();
  await last.focus();
  await expectInReach(last);

  await page.getByRole("link", { name: "See all recent curations" }).click();
  await expect(page).toHaveURL(/\/recent\/$/);
  await expect(message).toContainText("Your note wasn't saved.");
  const next = page.getByRole("button", { name: "Next curation" });
  await expectInReach(next.first());
  await next.first().click();
  await expectInReach(next.nth(1));

  // The second video stays in front when the message leaves and the feed fills the window again.
  await message.getByRole("button", { name: "Dismiss message" }).click();
  await expect(message).toHaveCount(0);
  await expectInReach(next.nth(1));
  expect((await next.nth(1).boundingBox())!.y).toBeGreaterThan(
    viewport.height - 60,
  );
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(
    viewport.height,
  );
});
