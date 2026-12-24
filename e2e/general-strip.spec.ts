import { devices, expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";
import { RESP_YT_ITEMS, stubCommon } from "./fixtures";

// The General strip opens at its beginning (docs/TOPIC_PAGE_DESIGN.md, "The General strip"; AC7), also when
// its first item comes in late. It takes a real browser: the snapping is what is being tested.

/** An uncurated topic with five suggestions. The session answers `late` ms after the page asks for it. */
async function openWithLateSession(page: Page, late: number) {
  await stubCommon(page, {
    wikidata: {},
    resolve: () => ({ title: "Osmosis", qid: "Q170165" }),
    youtube: () => RESP_YT_ITEMS,
  });
  await page.route("**/api/rest_v1/page/html/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!DOCTYPE html><html><body><section><p>Osmosis lead.</p></section></body></html>`,
    }),
  );
  await page.route("**/api/auth/session", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, late));
    await route.continue();
  });
  await page.goto("/topic/Osmosis/");
}

const { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor } =
  devices["iPhone 13"];
for (const [size, use] of [
  ["wide", {}],
  ["phone", { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor }],
] as const) {
  test.describe(size, () => {
    test.use(use);

    test("search buttons that arrive with the session are in view", async ({
      page,
      baseURL,
    }) => {
      await signIn(page, baseURL);
      await openWithLateSession(page, 2000);
      const card = page.locator("#general-band [data-card]").first();
      await expect(card).toBeVisible();
      const start = (await card.boundingBox())!.x;
      const search = page.getByRole("link", { name: /Search TikTok/ });
      await expect(search).toHaveCount(0);

      await expect(search).toBeVisible();
      // Long enough for the browser's own snapping to have had its say.
      await page.waitForTimeout(500);
      expect((await search.boundingBox())!.x).toBe(start);
      expect((await card.boundingBox())!.x).toBeGreaterThan(start);
    });
  });
}
