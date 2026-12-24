import { devices, expect, test, type Page } from "@playwright/test";
import { seedClips } from "../lib/data/seed";
import { signIn } from "./auth";
import { RESP_YT_ITEMS, stubCommon } from "./fixtures";
import { applyStub } from "./screenshots/catalog";

// Text that people and platforms supply stays in its box, however long a word in it is, and a name never
// covers the logo (docs/TOPIC_PAGE_DESIGN.md, "Long words and names"; AC41). It takes a real browser: jsdom
// has no layout.

const WORD =
  "https://en.wikipedia.org/wiki/Photosynthesis#Photosynthetic_membranes_and_organelles_in_eukaryotes";
const NAME = "Averylongusernamewithoutanyspacesfromanotherwiki2026";

/** What the seeded clips say, longest first, so that a title isn't replaced inside a note. */
const SUPPLIED = [
  ...new Set(
    seedClips.flatMap(({ caption, contextNote, creator, curatedBy }) => [
      caption,
      contextNote,
      creator.name,
      creator.handle,
      curatedBy ?? "",
    ]),
  ),
  "Photosynthesis",
]
  .filter(Boolean)
  .sort((a, b) => b.length - a.length);

/** Put the long word in place of every supplied text on the page. Returns how many there were. */
const lengthen = (page: Page) =>
  page.evaluate(
    ([supplied, word]) => {
      const texts = document.createTreeWalker(document.body, 4 /* text */);
      let count = 0;
      while (texts.nextNode()) {
        const node = texts.currentNode as Text;
        if (node.parentElement!.closest("script, style")) continue;
        const text = supplied.find((each) => node.data.includes(each));
        if (!text) continue;
        node.data = node.data.replace(text, word);
        count++;
      }
      return count;
    },
    [SUPPLIED, WORD] as const,
  );

/** Every long word that is drawn outside one of the boxes around it, and how much too wide the page is. */
const spilled = (page: Page) =>
  page.evaluate((word) => {
    const out: string[] = [];
    const { scrollWidth, clientWidth } = document.documentElement;
    if (scrollWidth > clientWidth + 1)
      out.push(`the page, by ${scrollWidth - clientWidth}px`);
    const texts = document.createTreeWalker(document.body, 4 /* text */);
    const range = document.createRange();
    while (texts.nextNode()) {
      const node = texts.currentNode as Text;
      if (!node.data.includes(word)) continue;
      range.selectNodeContents(node);
      const right = Math.max(
        ...[...range.getClientRects()].map((line) => line.right),
      );
      for (
        let box = node.parentElement!;
        box !== document.body;
        box = box.parentElement!
      ) {
        const { overflowX } = getComputedStyle(box);
        const { width, right: edge } = box.getBoundingClientRect();
        // Text for screen readers only, or in a row that scrolls or ends in an ellipsis.
        if (width < 3 || overflowX !== "visible") break;
        if (right > edge + 1) {
          out.push(`${box.tagName} ${box.className}, by ${right - edge}px`);
          break;
        }
      }
    }
    return out;
  }, WORD);

const { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor } =
  devices["iPhone 13"];
for (const [size, use] of [
  ["phone", { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor }],
  ["wide", { viewport: { width: 1280, height: 800 } }],
] as const)
  test.describe(size, () => {
    test.use(use);

    for (const [name, route, ready] of [
      ["home", "/", "Latest curation"],
      ["the feed", "/recent/", "Curator note"],
      ["a curated topic", "/topic/Photosynthesis/", "context by"],
    ] as const)
      test(`${name} keeps a long word in its box`, async ({ page }) => {
        await applyStub(page, name === "a curated topic" ? "curated" : "plain");
        await page.goto(route);
        await expect(page.getByText(ready).first()).toBeAttached();
        await page.waitForLoadState("networkidle");
        expect(await lengthen(page)).toBeGreaterThan(3);
        expect(await spilled(page)).toEqual([]);
      });

    test("so do a window and the message about a lost note", async ({
      page,
      baseURL,
    }) => {
      await signIn(page, baseURL, NAME);
      await stubCommon(page, {
        wikidata: {},
        resolve: () => ({ title: "Turgor", qid: "Q900000002" }),
        youtube: () =>
          RESP_YT_ITEMS.map((item) => ({ ...item, title: WORD + item.title })),
      });
      await page.route("**/api/rest_v1/page/html/**", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: "<!DOCTYPE html><html><body><section><p>Turgor.</p></section></body></html>",
        }),
      );
      await page.goto("/topic/Turgor/");
      const dialog = page.getByRole("dialog");
      await page.getByRole("button", { name: "Add video" }).first().click();
      await expect(dialog).toContainText(`signed in as ${NAME}`);
      const close = dialog.getByRole("button", { name: "Cancel" }).first();
      const [window, button] = await Promise.all([
        dialog.boundingBox(),
        close.boundingBox(),
      ]);
      expect(button!.x + button!.width).toBeLessThanOrEqual(
        window!.x + window!.width,
      );
      await close.click();

      await page
        .getByRole("button", { name: /^Curate this clip/ })
        .first()
        .click();
      await expect(dialog).toContainText(WORD);
      expect(await spilled(page)).toEqual([]);

      // The save fails after its window has closed.
      await page.route("**/topic/**", async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        await new Promise((resolve) => setTimeout(resolve, 500));
        return route.abort();
      });
      await dialog.getByLabel(/Context note/).fill("A note.");
      await dialog.getByRole("checkbox").check();
      await dialog.getByRole("button", { name: /Publish/ }).click();
      await dialog.getByText("Cancel").click();
      const message = page
        .getByRole("status")
        .filter({ hasText: "Couldn't publish" });
      await expect(message).toContainText(WORD.slice(0, 40));
      const [text, bar] = await message.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [range, el].map((each) => each.getBoundingClientRect().right);
      });
      expect(text).toBeLessThanOrEqual(bar);
    });
  });

for (const username of ["Reader (Wiki Ed)", NAME])
  test(`the name ${username} never covers the logo`, async ({
    page,
    baseURL,
  }) => {
    await signIn(page, baseURL, username);
    await applyStub(page, "curated");
    const account = page.getByRole("button", { name: `Account: ${username}` });
    for (const route of ["/", "/recent/", "/topic/Photosynthesis/"]) {
      await page.goto(route);
      for (const width of [320, 390, 640, 768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 780 });
        await expect(account).toBeVisible();
        const gap = () =>
          page.evaluate(() => {
            const edges = (selector: string) =>
              [...document.querySelectorAll(`header ${selector}`)]
                .map((el) => el.getBoundingClientRect())
                .filter((box) => box.width > 0);
            const logo = [
              ...edges("[data-projector-squeeze]"),
              ...edges(".projector-lockup-fit"),
            ];
            return (
              Math.min(...edges(".auth-account-trigger").map((b) => b.left)) -
              Math.max(...logo.map((b) => b.right))
            );
          });
        await expect
          .poll(gap, { message: `${route} at ${width}px` })
          .toBeGreaterThan(8);
      }
    }
    // The menu says the name in full.
    await account.click();
    const label = page.getByRole("menu").getByText(username, { exact: true });
    await expect(label).toBeVisible();
    const { width, height } = (await label.boundingBox())!;
    expect(width).toBeLessThanOrEqual(260);
    expect(height).toBeGreaterThan(12);
  });
