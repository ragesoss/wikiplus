import { devices, expect, test, type Page } from "@playwright/test";
import { stubCommon } from "./fixtures";

// Back, Forward, a reload, and a login return readers to the spot they left (docs/TOPIC_PAGE_DESIGN.md,
// "Back to the same spot"; AC37). It takes a real browser: the history, the scrolling, and the layout are
// what is being tested. Two topics, each with its own article, and sections about as long as real ones.

const QIDS: Record<string, string> = { Photosynthesis: "Q11982", Cat: "Q146" };
const TEXT =
  "Plants, algae and some bacteria turn light into chemical energy that is stored in sugars. ";

const articleHtml = (title: string) => `<!DOCTYPE html><html><body>
  <section data-mw-section-id="0"><p><b>${title}</b> ${TEXT.repeat(10)}</p></section>
  ${Array.from(
    { length: 10 },
    (
      _,
      i,
    ) => `<section data-mw-section-id="${i + 1}"><h2 id="S${i + 1}">${title} part ${i + 1}</h2>
      <p>${TEXT.repeat(5)}</p><p>A <a rel="mw:WikiLink" href="./Cat">cat</a>. ${TEXT.repeat(15)}</p></section>`,
  ).join("\n")}
</body></html>`;

/** Answers for Wikipedia, by title. The list it returns grows with every request that gets there. */
async function stubWikipedia(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await stubCommon(page, {
    wikidata: {},
    resolve: (url) => {
      const typed = new URL(url).searchParams.get("titles") ?? "";
      const title = typed.charAt(0).toUpperCase() + typed.slice(1);
      asked.push(`lookup ${typed}`);
      return { title, qid: QIDS[title] };
    },
  });
  await page.route("**/api/rest_v1/page/html/**", (route) => {
    const title = decodeURIComponent(route.request().url()).split("/html/")[1];
    asked.push(`article ${title}`);
    return route.fulfill({
      contentType: "text/html",
      body: articleHtml(title),
    });
  });
  return asked;
}

const heading = (page: Page, text: string) =>
  page.getByRole("heading", { level: 2, name: text, exact: true });

/** How far a section's heading is from the top of the window. */
const topOf = async (page: Page, text: string) =>
  Math.round((await heading(page, text).boundingBox())!.y);

const expectTop = (page: Page, text: string, top: number) =>
  expect(async () => {
    expect(await topOf(page, text)).toBeGreaterThanOrEqual(top - 1);
    expect(await topOf(page, text)).toBeLessThanOrEqual(top + 1);
  }).toPass({ timeout: 5000 });

const openSections = (page: Page) =>
  page.locator('h2 button[aria-expanded="true"]').allTextContents();

const expectHeight = (page: Page, height: number) =>
  expect
    .poll(() => page.evaluate(() => window.scrollY), { timeout: 5000 })
    .toBe(height);

/** Scrolls until the section's heading is just past the top of the window, and says where it is then. */
async function readInto(page: Page, text: string) {
  await heading(page, text).evaluate((h) =>
    window.scrollTo(0, window.scrollY + h.getBoundingClientRect().top + 20),
  );
  await page.waitForFunction(() => history.state?.wikiplusPlace?.slug);
  await page.waitForTimeout(400); // The place is kept once the window has been still for 300 ms.
  return topOf(page, text);
}

/** Follows the link to Cat in the section being read. */
async function followLink(page: Page, section: string) {
  await page
    .locator("section", { has: heading(page, section) })
    .last()
    .getByRole("link", { name: "cat", exact: true })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cat");
}

const PART = "Photosynthesis part 7";

for (const screen of ["wide", "phone"] as const) {
  test.describe(`a topic on a ${screen} screen`, () => {
    test.use(
      screen === "phone"
        ? {
            viewport: devices["iPhone 13"].viewport,
            isMobile: true,
            hasTouch: true,
          }
        : { viewport: { width: 1280, height: 800 } },
    );

    async function openAndRead(page: Page) {
      await page.goto("/topic/Photosynthesis/");
      await expect(heading(page, PART)).toBeVisible();
      if (screen === "phone") {
        await page.getByRole("button", { name: PART }).click();
        await page
          .getByRole("button", { name: "Photosynthesis part 2" })
          .click();
      }
      return readInto(page, PART);
    }

    /** The reader is where `openAndRead` left them: `top` is what it returned. */
    async function expectSameSpot(page: Page, top: number) {
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Photosynthesis",
      );
      await expectTop(page, PART, top);
      expect(await openSections(page)).toEqual(
        screen === "phone" ? ["Photosynthesis part 2", PART] : [],
      );
    }

    test("Back and Forward return to the spot, and Wikipedia isn't asked again", async ({
      page,
    }) => {
      const asked = await stubWikipedia(page);
      const top = await openAndRead(page);
      await followLink(page, PART);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect(await openSections(page)).toEqual([]);
      if (screen === "phone")
        await page.getByRole("button", { name: "Cat part 4" }).click();
      const catTop = await readInto(page, "Cat part 4");
      const before = [...asked];

      await page.goBack();
      await expectSameSpot(page, top);

      await page.goForward();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cat");
      await expectTop(page, "Cat part 4", catTop);
      expect(asked).toEqual(before);
    });

    test("a reload returns to the spot", async ({ page }) => {
      await stubWikipedia(page);
      const top = await openAndRead(page);
      await page.reload();
      await expectSameSpot(page, top);
    });

    test("Back returns to the spot after the page in front was reloaded", async ({
      page,
    }) => {
      await stubWikipedia(page);
      const top = await openAndRead(page);
      await followLink(page, PART);
      await page.reload();
      await expect(heading(page, "Cat part 1")).toBeVisible();
      await page.goBack();
      await expectSameSpot(page, top);
    });

    test("and also when the reader didn't wait for the article on the way", async ({
      page,
    }) => {
      await stubWikipedia(page);
      const top = await openAndRead(page);
      await followLink(page, PART);
      await page.reload();
      await expect(heading(page, "Cat part 1")).toBeVisible();
      const noAnswer = () => {};
      await page.route("**/api/rest_v1/page/html/**", noAnswer);
      await page.goBack();
      await expect(page).toHaveURL(/Photosynthesis/);
      await expect(page.getByText("Loading article…")).toBeAttached();
      await page.unroute("**/api/rest_v1/page/html/**", noAnswer);
      await page.reload();
      await expectSameSpot(page, top);
    });

    test("logging in returns to the spot", async ({ page }) => {
      await stubWikipedia(page);
      // Stands in for Auth.js and Wikipedia's login page: straight back to where the reader was.
      await page.route("**/api/auth/providers", (route) =>
        route.fulfill({
          json: { wikimedia: { id: "wikimedia", type: "oauth" } },
        }),
      );
      await page.route("**/api/auth/signin/wikimedia**", (route) =>
        route.fulfill({
          json: {
            url: new URLSearchParams(route.request().postData()!).get(
              "callbackUrl",
            ),
          },
        }),
      );
      const top = await openAndRead(page);
      const back = page.waitForEvent("load");
      await page.getByRole("button", { name: "Log in with Wikipedia" }).click();
      await back;
      await expectSameSpot(page, top);
    });
  });
}

test("what the reader does ends the hold: they are never moved back", async ({
  page,
}) => {
  await stubWikipedia(page);
  await page.goto("/topic/Photosynthesis/");
  await expect(heading(page, PART)).toBeVisible();
  const top = await readInto(page, PART);
  await followLink(page, PART);
  await page.goBack();
  await expectTop(page, PART, top);
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 500);
  await expect(async () =>
    expect(await topOf(page, PART)).toBeLessThan(-500),
  ).toPass();
  const now = await page.evaluate(() => window.scrollY);
  // Something above the text grows, as a late picture would.
  await page.evaluate(() => {
    const late = document.createElement("div");
    late.style.height = "300px";
    document.querySelector("main")!.prepend(late);
  });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBe(now);
});

test.describe("near the end of an article", () => {
  test.use({
    viewport: devices["iPhone 13"].viewport,
    isMobile: true,
    hasTouch: true,
  });

  // The article comes from memory and its videos after it, so at first the page doesn't reach as far down as
  // the spot was.
  for (const part of ["Photosynthesis part 9", "Photosynthesis part 10"])
    test(`Back returns to the spot: ${part}`, async ({ page }) => {
      await stubWikipedia(page);
      await page.goto("/topic/Photosynthesis/");
      await expect(heading(page, part)).toBeVisible();
      await page.getByRole("button", { name: part }).click();
      const top = await readInto(page, part);
      await followLink(page, part);
      await page.goBack();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Photosynthesis",
      );
      await expectTop(page, part, top);
      await page.waitForTimeout(500);
      await expectTop(page, part, top);
    });
});

test("a reader who scrolls while the article loads stays where they are", async ({
  page,
}) => {
  await stubWikipedia(page);
  await page.goto("/topic/Photosynthesis/");
  await expect(heading(page, PART)).toBeVisible();
  await readInto(page, PART);
  let send = () => {};
  const asked = new Promise<void>((resolve) => (send = resolve));
  await page.route("**/api/rest_v1/page/html/**", async (route) => {
    await asked;
    await route.fallback();
  });
  await page.reload();
  await expect(page.locator("#general-band [data-card]").first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 250);
  await expectHeight(page, 250);
  send();
  await expect(heading(page, PART)).toBeVisible();
  await page.waitForTimeout(500);
  await expectHeight(page, 250);
});

test("Back works after an in-page link, such as the skip link", async ({
  page,
}) => {
  await stubWikipedia(page);
  await page.goto("/topic/Photosynthesis/");
  await expect(heading(page, "Photosynthesis part 1")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main-content$/);
  await followLink(page, "Photosynthesis part 1");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Photosynthesis",
  );
});

test("an address that needs correcting loads its article once", async ({
  page,
}) => {
  const asked = await stubWikipedia(page);
  await page.goto("/topic/photosynthesis/");
  await expect(page).toHaveURL(/\/topic\/Photosynthesis\/$/);
  await expect(heading(page, "Photosynthesis part 1")).toBeVisible();
  expect(asked).toEqual(["lookup photosynthesis", "article Photosynthesis"]);
});

test("the home page opens inside the app and comes back at the same height", async ({
  page,
}) => {
  const asked = await stubWikipedia(page);
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto("/topic/Photosynthesis/");
  await expect(heading(page, "Photosynthesis part 1")).toBeVisible();
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));
  await page.getByRole("link", { name: "wiki+" }).click();
  await expect(page).toHaveURL("/");

  const card = page.getByRole("link", { name: /^Photosynthesis/ });
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const height = await page.evaluate(() => window.scrollY);
  expect(height).toBeGreaterThan(100);
  await card.click();
  await expect(heading(page, "Photosynthesis part 1")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL("/");
  await expectHeight(page, height);

  expect(await page.evaluate(() => "sameDocument" in window)).toBe(true);
  expect(asked).toEqual(["lookup Photosynthesis", "article Photosynthesis"]);
});

test("a page that grows after it opens comes back at the same height", async ({
  page,
}) => {
  await page.goto("/about/");
  await page.evaluate(() => window.scrollTo(0, 500));
  await page.waitForTimeout(500);
  const height = await page.evaluate(() => window.scrollY);
  expect(height).toBeGreaterThan(100);
  // Clicked from here, so the window doesn't move to the link first.
  await page
    .getByRole("main")
    .getByRole("link", { name: "See recent curations" })
    .dispatchEvent("click");
  await expect(page).toHaveURL(/\/recent/);
  await expect(page.getByRole("article").first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/about/);
  await expectHeight(page, height);
  await page.waitForTimeout(500);
  await expectHeight(page, height);
});

test("a feed comes back at the video that was in the window", async ({
  page,
}) => {
  await stubWikipedia(page);
  await page.goto("/recent/");
  const items = page.getByRole("main").getByRole("article");
  const third = items.nth(2);
  await expect(third).toBeAttached();
  await third.evaluate((el) => el.scrollIntoView());
  await expect(third).toBeInViewport({ ratio: 0.9 });
  await page.waitForTimeout(500);
  await third.getByRole("link", { name: /Photosynthesis/ }).click();
  await expect(heading(page, "Photosynthesis part 1")).toBeVisible();
  await page.goBack();
  await expect(third).toBeInViewport({ ratio: 0.9 });
  await page.reload();
  await expect(third).toBeInViewport({ ratio: 0.9 });
});
