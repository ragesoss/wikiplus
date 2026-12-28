import { devices, expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";
import { RESP_YT_ITEMS, stubCommon } from "./fixtures";
import { loseNote } from "./lose-note";
import { applySkin } from "./screenshots/catalog";

// The control that has the keyboard shows it, and is in view (docs/TOPIC_PAGE_DESIGN.md, "Keyboard focus";
// AC39). It takes a real browser: what is tested is the colors on the screen and the browser's own scrolling.

const TEXT =
  "Water moves through a membrane toward the side with more dissolved in it. ";
const ARTICLE = `<!DOCTYPE html><html><body>
  <section data-mw-section-id="0"><p><b>Tonicity</b> ${TEXT.repeat(6)}</p></section>
  ${Array.from(
    { length: 6 },
    (_, i) => `<section data-mw-section-id="${i + 1}">
      <h2 id="Part_${i + 1}">Part ${i + 1}</h2>
      <p>A <a rel="mw:WikiLink" href="./Cell">cell</a>. ${TEXT.repeat(20)}
      A <a rel="mw:WikiLink" href="./Membrane">membrane</a>.</p></section>`,
  ).join("\n")}
</body></html>`;

/**
 * An uncurated topic with five suggestions, six sections, and a signed-in reader. No other test opens this topic:
 * they share a database, and hiding one of its suggestions there would hide it here.
 */
async function openTopic(
  page: Page,
  baseURL?: string,
  suggestions = RESP_YT_ITEMS,
) {
  await signIn(page, baseURL);
  await stubCommon(page, {
    wikidata: {},
    resolve: () => ({ title: "Tonicity", qid: "Q900000001" }),
    youtube: () => suggestions,
  });
  await page.route("**/api/rest_v1/page/html/**", (route) =>
    route.fulfill({ contentType: "text/html", body: ARTICLE }),
  );
  await page.route("**/embed/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<button>Play</button>",
    }),
  );
  await page.goto("/topic/Tonicity/");
  await expect(page.getByRole("link", { name: /Search TikTok/ })).toBeVisible();
  await expect(play(page).nth(4)).toBeAttached();
}
const play = (page: Page) => page.getByRole("button", { name: /^Play:/ });

/** The control that has the focus: its name and look, where it is, and how much of it can be seen. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const { x, y, width, height } = el.getClientRects()[0];
    const card = el.closest("[data-card]")?.getBoundingClientRect();
    let seen = 0;
    for (const across of [0.1, 0.3, 0.5, 0.7, 0.9])
      for (const down of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const hit = document.elementFromPoint(
          x + width * across,
          y + height * down,
        );
        if (hit && el.contains(hit)) seen += 1 / 25;
      }
    return {
      name: (el.getAttribute("aria-label") ?? el.innerText).slice(0, 60),
      look: `${el.tagName}.${el.className}`,
      box: { x, y, width, height },
      card: card && { left: card.left, right: card.right },
      seen,
      inBand: Boolean(el.closest("#general-band")),
      inPlayer: Boolean(el.closest('[aria-label="Video player"]')),
    };
  });
type Stop = NonNullable<Awaited<ReturnType<typeof focused>>>;

/** Wait until the page has answered a focus: it scrolls at once, and draws a button's line over 150 ms. */
const settle = (page: Page) =>
  page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    const fades = document
      .getAnimations()
      .filter((a) => a instanceof CSSTransition);
    await Promise.allSettled(fades.map((a) => a.finished));
  });

/** Press a key until `done`, and say what had the focus after each press. */
async function walk(
  page: Page,
  key: "Tab" | "Shift+Tab",
  done: (stop: Stop | null, count: number) => boolean,
) {
  const stops: Stop[] = [];
  for (let i = 1; i <= 150; i++) {
    await page.keyboard.press(key);
    await settle(page);
    const stop = await focused(page);
    if (stop) stops.push(stop);
    if (done(stop, i)) break;
  }
  return stops;
}
const hidden = (stops: Stop[]) =>
  stops.filter((s) => s.seen < 0.5).map((s) => `${s.name} (${s.seen})`);

/** From where the focus is to the end of the page, and back to its start: every control that couldn't be seen. */
async function hiddenBothWays(page: Page) {
  const there = await walk(page, "Tab", (stop, n) => !stop && n > 1);
  const back = await walk(page, "Shift+Tab", (stop, n) => !stop && n > 1);
  expect(back.length).toBeGreaterThan(30);
  return hidden([...there, ...back]);
}

/** How much of a line 2 px wide around the control changes its color by 3:1 or more with the focus. */
async function ringOf(page: Page, meter: Page, { box }: Stop) {
  const { width, height } = page.viewportSize()!;
  const x = Math.max(0, box.x - 8);
  const y = Math.max(0, box.y - 8);
  const clip = {
    x,
    y,
    width: Math.min(width, box.x + box.width + 8) - x,
    height: Math.min(height, box.y + box.height + 8) - y,
  };
  const withFocus = await page.screenshot({ clip });
  // The next Tab goes on from here.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await settle(page);
  const without = await page.screenshot({ clip });
  return meter.evaluate(
    async ([a, b, line]) => {
      const lights = async (png: string) => {
        const file = await fetch(`data:image/png;base64,${png}`);
        const image = await createImageBitmap(await file.blob());
        const paper = new OffscreenCanvas(image.width, image.height);
        const pen = paper.getContext("2d")!;
        pen.drawImage(image, 0, 0);
        const { data } = pen.getImageData(0, 0, image.width, image.height);
        const part = (v: number) =>
          v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        return Array.from(
          { length: data.length / 4 },
          (_, i) =>
            0.2126 * part(data[i * 4] / 255) +
            0.7152 * part(data[i * 4 + 1] / 255) +
            0.0722 * part(data[i * 4 + 2] / 255),
        );
      };
      const [on, off] = [await lights(a), await lights(b)];
      const changed = on.filter((light, i) => {
        const [dark, bright] = [light, off[i]].sort((p, q) => p - q);
        return (bright + 0.05) / (dark + 0.05) >= 3;
      });
      return changed.length / line;
    },
    [
      withFocus.toString("base64"),
      without.toString("base64"),
      4 * (box.width + box.height),
    ] as const,
  );
}

test.use({ contextOptions: { reducedMotion: "reduce" } });

for (const skin of ["light", "zine-dark"] as const) {
  test(`every kind of control shows a ring: ${skin}`, async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(60_000);
    await applySkin(page, skin, baseURL);
    await openTopic(page, baseURL);
    const meter = await context.newPage();
    const looks = new Set<string>();
    const weak: string[] = [];
    await walk(page, "Tab", (stop) => {
      if (stop) looks.add(stop.look);
      return stop === null && looks.size > 0;
    });
    expect(looks.size).toBeGreaterThan(12);
    await page.evaluate(() => window.scrollTo(0, 0));
    for (let i = 0; i < 150 && looks.size > 0; i++) {
      await page.keyboard.press("Tab");
      await settle(page);
      const stop = await focused(page);
      if (!stop || !looks.delete(stop.look)) continue;
      // The search field has a quiet cue of its own.
      if (stop.look.startsWith("INPUT")) continue;
      const ring = await ringOf(page, meter, stop);
      if (ring < 0.8) weak.push(`${stop.name}: ${Math.round(ring * 100)}%`);
    }
    expect(weak).toEqual([]);
  });
}

const { viewport, isMobile, hasTouch, userAgent } = devices["iPhone 13"];
const phone = { viewport, isMobile, hasTouch, userAgent };
for (const [size, use] of [
  ["wide", {}],
  ["phone", phone],
] as const) {
  test.describe(size, () => {
    test.use(use);

    test("Tab and Shift+Tab keep the control in view", async ({
      page,
      baseURL,
    }) => {
      await openTopic(page, baseURL);
      const there = await walk(page, "Tab", (stop, n) => !stop && n > 1);
      expect(there.length).toBeGreaterThan(30);
      expect(hidden(there)).toEqual([]);
      const back = await walk(page, "Shift+Tab", (stop, n) => !stop && n > 1);
      expect(back.length).toBeGreaterThan(30);
      expect(hidden(back)).toEqual([]);

      // Along the strip, the whole card comes into the row.
      const cards = [...there, ...back].filter((s) => s.inBand && s.card);
      expect(cards.length).toBeGreaterThanOrEqual(30);
      for (const { name, card } of cards) {
        expect(card!.left, name).toBeGreaterThanOrEqual(0);
        expect(card!.right, name).toBeLessThanOrEqual(
          page.viewportSize()!.width,
        );
      }
    });

    test("and clear of a player that is docked over the page", async ({
      page,
      baseURL,
    }) => {
      await openTopic(page, baseURL);
      await play(page).first().focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("iframe")).toBeVisible();
      const stops = await walk(page, "Tab", (stop, n) => !stop && n > 1);
      expect(stops.length).toBeGreaterThan(20);
      expect(hidden(stops)).toEqual([]);
    });
  });
}

// The two together leave little of a laptop's window. An upright video takes the most.
for (const [shape, vertical, height] of [
  ["a video", false, 617],
  ["an upright video", true, 720],
] as const)
  test.describe(`a laptop window ${height}px tall`, () => {
    test.use({ viewport: { width: 1280, height } });

    test(`has room for the control between the header, ${shape} and a message`, async ({
      page,
      baseURL,
    }) => {
      const suggestions = RESP_YT_ITEMS.map((item) => ({ ...item, vertical }));
      await openTopic(page, baseURL, suggestions);
      await play(page).first().focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("iframe")).toBeVisible();
      // This one is cut off, so it hides nothing for the other tests.
      await page.route("**/topic/**", (route) =>
        route.request().method() === "POST" ? route.abort() : route.fallback(),
      );
      await page
        .getByRole("button", { name: /^Dismiss as not relevant/ })
        .last()
        .click();
      await expect(
        page.getByRole("region", { name: "Status message" }),
      ).toContainText("Couldn't dismiss that");
      expect(await hiddenBothWays(page)).toEqual([]);
    });
  });

test.describe("a window half that tall", () => {
  test.use({ viewport: { width: 1280, height: 500 } });

  test("shows the control first, and the room below it only as far as it fits", async ({
    page,
    baseURL,
  }) => {
    await openTopic(page, baseURL);
    await play(page).first().focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("iframe")).toBeVisible();
    // The last picture is to the right of the player, so nothing has to cover any of it.
    const last = await play(page).last().getAttribute("aria-label");
    const isLast = (stop: Stop | null) => stop?.name === last!.slice(0, 60);
    const stops = await walk(page, "Tab", isLast);
    expect(stops.at(-1)).toMatchObject({ name: last!.slice(0, 60) });
    expect(stops.at(-1)!.seen).toBeCloseTo(1);
  });
});

test("a login button keeps the focus when its request gets lost (AC42)", async ({
  page,
}) => {
  await page.route("**/api/auth/signin/**", (route) => route.abort());
  await page.goto("/");
  const logIn = page.getByRole("button", { name: "Log in with Wikipedia" });
  await logIn.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("region", { name: "Status message" }),
  ).toContainText("Couldn't sign in just now");
  await expect(logIn).toBeFocused();
  await expect(page).toHaveURL("/");
});

test("Tab brings the whole note field of a form into view", async ({
  page,
  baseURL,
}) => {
  await signIn(page, baseURL);
  await page.goto("/contribute/");
  const note = page.getByLabel(/^Context note/);
  await expect(note).toBeVisible();
  const goToTop = () =>
    page.evaluate(async () => {
      window.scrollTo(0, 0);
      // The header is taller there, which moves the form. That takes a moment.
      for (let frame = 0; frame < 3; frame++)
        await new Promise(requestAnimationFrame);
    });
  for (const height of [420, 480, 540, 600, 660]) {
    await page.setViewportSize({ width: 1280, height });
    await goToTop();
    await page
      .getByLabel("Creator handle")
      .evaluate((el) => el.focus({ preventScroll: true }));
    await page.keyboard.press("Tab");
    await expect(note).toBeFocused();
    await expect(note, `${height}px tall`).toBeInViewport({ ratio: 1 });
  }
  // Whoever comes to this browser tab with Ctrl+Tab finds it as they left it.
  await page.setViewportSize({ width: 1280, height: 420 });
  await goToTop();
  await expect(note).not.toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Control+Tab");
  await expect(note).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test.describe("a small phone", () => {
  test.use({ ...phone, viewport: { width: 320, height: 568 } });

  test("has room for the control above a message of many lines", async ({
    page,
    baseURL,
  }) => {
    const suggestions = RESP_YT_ITEMS.map((item) => ({
      ...item,
      title: `${item.title}, and everything else there is to know about it`,
    }));
    await openTopic(page, baseURL, suggestions);
    await page
      .getByRole("button", { name: /^Curate this clip/ })
      .first()
      .click();
    const message = await loseNote(page);
    expect((await message.boundingBox())!.height).toBeGreaterThan(100);
    expect(await hiddenBothWays(page)).toEqual([]);
  });
});

test.describe("an upright phone", () => {
  test.use({ ...phone, viewport: { width: 360, height: 640 } });

  test("keeps its search field in use when the on-screen keyboard makes the window short", async ({
    page,
    baseURL,
  }) => {
    await openTopic(page, baseURL);
    await play(page).first().tap();
    await page.getByRole("button", { name: "Search" }).tap();
    await page.keyboard.type("Osm");
    await page.setViewportSize({ width: 360, height: 300 });
    await page.keyboard.type("osis");
    await expect(page.getByRole("combobox")).toHaveValue("Osmosis");
    await expect(
      page.getByRole("button", { name: "Move to top of the screen" }),
    ).toBeVisible();
  });
});

test.describe("a page zoomed in to 400%", () => {
  test.use({ viewport: { width: 320, height: 256 } });

  test("shows a video together with its Close button", async ({
    page,
    baseURL,
  }) => {
    await openTopic(page, baseURL);
    await play(page).first().click();
    await expect(
      page.getByRole("button", { name: "Close video player" }),
    ).toBeInViewport({ ratio: 1 });
  });
});

test.describe("a phone on its side", () => {
  test.use({ ...phone, viewport: { width: 844, height: 390 } });

  test("Tab can't get behind a video that fills the window", async ({
    page,
    baseURL,
  }) => {
    await openTopic(page, baseURL);
    const opener = play(page).first();
    await opener.focus();
    const spot = await page.evaluate(() => scrollY);
    await page.keyboard.press("Enter");
    const close = page.getByRole("button", { name: "Close video player" });
    await expect(close).toBeVisible();

    const stops = await walk(page, "Tab", (_, n) => n === 8);
    expect(stops.length).toBeGreaterThan(0);
    expect(stops.filter((s) => !s.inPlayer).map((s) => s.name)).toEqual([]);

    await close.focus();
    await page.keyboard.press("Enter");
    await expect(close).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(spot);
  });
});
