import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, devices, expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";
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
  const link = page
    .locator("section", { has: heading(page, section) })
    .last()
    .getByRole("link", { name: "cat", exact: true });
  // The header gets lower as soon as the page leaves its top, which moves the text once more. A click waits
  // until its target is still, but only before it scrolls there itself.
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cat");
}

/**
 * Stands in for Wikipedia's login page, which here sends the reader straight back with `answer`, if there is one.
 * Auth.js is the real one. `meanwhile` is what happens while the reader is on that page. It has to be a page: when
 * a test redirects a request, the browser believes that the reader never left our site.
 */
const stubLoginPage = (
  page: Page,
  answer?: string,
  meanwhile = async () => {},
) =>
  page.route("https://en.wikipedia.org/w/rest.php/oauth2/**", async (route) => {
    const { searchParams } = new URL(route.request().url());
    const back = `${searchParams.get("redirect_uri")}?${answer}`;
    await meanwhile();
    return route.fulfill({
      contentType: "text/html",
      body: answer
        ? `<script>location.replace(${JSON.stringify(back)})</script>`
        : "Wikipedia's login page",
    });
  });
const logIn = (page: Page) =>
  page.getByRole("button", { name: "Log in with Wikipedia" });
const message = (page: Page) =>
  page.getByRole("region", { name: "Status message" });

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
      await logIn(page).click();
      await back;
      await expectSameSpot(page, top);
    });

    test("so does a login that is cancelled at Wikipedia, which the page says (AC42)", async ({
      page,
    }) => {
      await stubWikipedia(page);
      await stubLoginPage(page, "error=access_denied");
      const top = await openAndRead(page);
      const { href } = new URL(page.url());
      await logIn(page).click();
      await expect(message(page)).toHaveText(
        /Notice: Login cancelled\. You can try again whenever you're ready\./,
      );
      await expectSameSpot(page, top);
      expect(page.url()).toBe(href);
      await expect(logIn(page)).toBeEnabled();
    });

    test("so does one that took too long (AC42)", async ({ page, context }) => {
      await stubWikipedia(page);
      // The browser drops what Auth.js keeps for a login after 15 minutes, except for the page it was started from.
      await stubLoginPage(page, "code=too-late", () =>
        context.clearCookies({ name: /pkce|state/ }),
      );
      const top = await openAndRead(page);
      await logIn(page).click();
      await expect(message(page)).toHaveText(
        /Problem: Couldn't sign in just now — please try again\./,
      );
      await expectSameSpot(page, top);
    });

    test("so does one whose first request gets lost (AC42)", async ({
      page,
    }) => {
      await stubWikipedia(page);
      await page.route("**/api/auth/providers", (route) => route.abort());
      const top = await openAndRead(page);
      await logIn(page).click();
      await expect(message(page)).toContainText("Couldn't sign in just now");
      await expectSameSpot(page, top);
    });
  });
}

test("a cancelled login keeps a form's address, and is no news on the next page (AC42)", async ({
  page,
}) => {
  await stubLoginPage(page, "error=access_denied");
  await page.goto("/contribute/?qid=Q146");
  await logIn(page).last().click();
  await expect(message(page)).toContainText("Login cancelled.");
  await expect(page).toHaveURL("/contribute/?qid=Q146");
  await page.getByRole("link", { name: "wiki+" }).first().click();
  await expect(page).toHaveURL("/");
  await expect(message(page)).toHaveCount(0);
});

for (const [what, words] of [
  ["cancelled at Wikipedia", "Login cancelled."],
  ["lost on the way there", "Couldn't sign in just now"],
] as const)
  test(`a topic that corrects its own address goes on saying that a login was ${what} (AC42)`, async ({
    page,
  }) => {
    await stubWikipedia(page);
    // Wikipedia is slow to say how the title is written, so the reader is quicker.
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route("https://en.wikipedia.org/w/api.php**", async (route) => {
      await answered;
      await route.fallback();
    });
    if (what === "cancelled at Wikipedia")
      await stubLoginPage(page, "error=access_denied");
    else await page.route("**/api/auth/signin/**", (route) => route.abort());
    await page.goto("/topic/photosynthesis/");
    await logIn(page).click();
    await expect(message(page)).toContainText(words);
    await expect(page).toHaveURL("/topic/photosynthesis/");
    answer();
    await expect(page).toHaveURL("/topic/Photosynthesis/");
    await expect(heading(page, PART)).toBeVisible();
    await expect(message(page)).toContainText(words);
    await followLink(page, PART);
    await expect(message(page)).toHaveCount(0);
  });

test("a login request that gets lost on the home page stays there, whatever login came before (AC42)", async ({
  page,
}) => {
  await stubLoginPage(page);
  await page.goto("/about/");
  await logIn(page).click();
  await expect(page.getByText("Wikipedia's login page")).toBeVisible();
  await page.goto("/");
  await page.route("**/api/auth/providers", (route) => route.abort());
  await logIn(page).click();
  await expect(message(page)).toContainText("Couldn't sign in just now");
  await expect(page).toHaveURL("/");
});

test("a login says at once that it can't work where cookies are blocked (AC42)", async ({
  baseURL,
}, testInfo) => {
  const profile = testInfo.outputPath("profile");
  await mkdir(join(profile, "Default"), { recursive: true });
  await writeFile(
    join(profile, "Default", "Preferences"),
    JSON.stringify({
      profile: { default_content_setting_values: { cookies: 2 } },
    }),
  );
  // The small browser that tests use otherwise doesn't read a reader's settings.
  const browser = await chromium.launchPersistentContext(profile, {
    baseURL,
    channel: "chromium",
  });
  const page = await browser.newPage();
  await stubLoginPage(page);
  await page.goto("/about/");
  await logIn(page).click();
  await expect(message(page)).toContainText("Couldn't sign in just now");
  await expect(page).toHaveURL("/about/");
  await browser.close();
});

test("a logout that gets lost says so, and the next one works (AC42)", async ({
  page,
  baseURL,
}) => {
  await signIn(page, baseURL);
  await page.goto("/recent/");
  const account = page.getByRole("button", { name: /^Account:/ });
  await expect(account).toBeVisible();
  const logOut = async () => {
    await account.click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
  };
  // Auth.js refuses a logout without what the first request brings. Without an answer to the last one, which asks
  // who is logged in, it shows everybody as logged out.
  const asked = ["csrf", "session"].map((what) => `**/api/auth/${what}`);
  for (const url of asked) await page.route(url, (route) => route.abort());
  await logOut();
  await expect(message(page)).toContainText("Couldn't sign you out just now");
  await expect(page).toHaveURL("/recent/");
  await expect(account).toBeVisible();
  for (const url of asked) await page.unroute(url);
  await page.reload();
  await logOut();
  await expect(page).toHaveURL("/");
  await expect(logIn(page)).toBeVisible();
  await expect(message(page)).toHaveCount(0);
});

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
