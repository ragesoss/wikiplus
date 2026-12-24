import { expect, test, type Page } from "@playwright/test";
import { LOGIN_FAILED_COOKIE } from "../lib/auth/login-failure";

// In a feed, the whole video, some of its note, and the way to the next video are in view together, in every
// window from 320 × 568 up, also while a status message shows (docs/specs/ux-joy-pass.md AC4). It takes a real
// browser: what is tested is the layout.

const WINDOWS = [
  [320, 568],
  [375, 553],
  [390, 664],
  [568, 320],
  [768, 1024],
  [820, 620],
  [900, 600],
  [960, 800],
  [1000, 560],
  [1023, 760],
  [1280, 577],
  [1440, 900],
];

/** Nothing the app says is longer: a note that went over the write limit, on a video with a long title. */
const LONGEST = `You're doing that a bit too fast — give it a moment, then try again. Your note on “${"A title of sixty characters. ".repeat(2)}…” wasn't saved.`;

/** Brings the first video of a shape to the front, and measures what the reader sees of it. */
const look = (page: Page, shape: "landscape" | "vertical") =>
  page.evaluate(async (shape) => {
    const frame = document.querySelector(`.feed-frame-${shape}`)!;
    const item = frame.closest(".feed-item")!;
    item.scrollIntoView({ block: "start", behavior: "instant" });
    await new Promise(requestAnimationFrame);
    const box = (el: Element) => el.getBoundingClientRect();
    const message = document.querySelector(".status-message");
    const next = item.querySelector('[aria-label="Next curation"]')!;
    const { x, y, width, height } = box(next);
    // Where the feed ends for the eye: below the header, above the message.
    const view = {
      top: box(document.querySelector("header")!).bottom,
      bottom: message ? box(message).top : window.innerHeight,
    };
    const inView = (el: Element) =>
      box(el).top >= view.top - 1 &&
      box(el).bottom <= view.bottom + 1 &&
      box(el).left >= -1 &&
      box(el).right <= window.innerWidth + 1;
    return {
      video: inView(frame),
      shape: box(frame).width / box(frame).height,
      size: Math.round(Math.max(box(frame).width, box(frame).height)),
      note: Math.round(box(item.querySelector(".feed-panel > div")!).height),
      noteIsBeside:
        box(item.querySelector(".feed-panel")!).left >= box(frame).right - 1,
      next: inView(next),
      nextInReach: next.contains(
        document.elementFromPoint(x + width / 2, y + height / 2),
      ),
      pageScrolls:
        document.documentElement.scrollHeight > window.innerHeight + 1,
    };
  }, shape);

for (const [when, note] of [
  ["alone", 120],
  ["with the longest message there is", 80],
] as const)
  test(`a feed shows the whole video, some of its note, and the way on: ${when} (AC4)`, async ({
    page,
    context,
    baseURL,
  }) => {
    const withMessage = when !== "alone";
    if (withMessage)
      await context.addCookies([
        { name: LOGIN_FAILED_COOKIE, value: "cancelled", url: baseURL },
      ]);
    await page.goto("/recent/");
    await expect(page.locator(".feed-frame-vertical").first()).toBeAttached();
    const message = page.getByRole("region", { name: "Status message" });
    if (withMessage)
      await message
        .getByText("Login cancelled.")
        .evaluate((el, text) => (el.lastChild!.textContent = text), LONGEST);
    else await expect(message).toHaveCount(0);

    for (const [width, height] of WINDOWS) {
      await page.setViewportSize({ width, height });
      // A phone on its side is lower than the windows this is promised for. Everything is in view there too, but
      // under a long message it is small, and the note is a line that scrolls.
      const least =
        height < 400 ? { video: 100, note: 40 } : { video: 120, note };
      for (const shape of ["landscape", "vertical"] as const) {
        const seen = await look(page, shape);
        const where = `${width} × ${height}, ${shape}: ${JSON.stringify(seen)}`;
        expect(seen, where).toMatchObject({
          video: true,
          next: true,
          nextInReach: true,
          pageScrolls: false,
          // In a window clearly wider than tall. The video is larger that way.
          noteIsBeside: width / height >= 5 / 4,
        });
        expect(seen.shape, where).toBeCloseTo(
          shape === "landscape" ? 16 / 9 : 9 / 16,
          1,
        );
        expect(seen.size, where).toBeGreaterThanOrEqual(least.video);
        expect(seen.note, where).toBeGreaterThanOrEqual(least.note);
      }
    }
  });
