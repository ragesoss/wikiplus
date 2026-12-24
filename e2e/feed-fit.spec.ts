import { expect, test, type Page } from "@playwright/test";
import { LOGIN_FAILED_COOKIE } from "../lib/auth/login-failure";

// In a feed, the whole video, its title, its creator, and the way to the next video are in view together, in every
// window from 320 × 568 up. Under a status message, the video, the title, and the way on still are
// (docs/specs/ux-joy-pass.md AC4). It takes a real browser: what is tested is the layout.

const WINDOWS = [
  [320, 568],
  [375, 553],
  [390, 664],
  [390, 844],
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

    // The part of the panel that scrolls: the title, then the creator, the chips, and the note in one box.
    const panel = item.querySelector(".feed-panel > div")!;
    const [title, curation] = panel.children;
    const words = document.createTreeWalker(curation, NodeFilter.SHOW_TEXT);
    const creator = words.nextNode()!;
    while (words.nextNode()!.textContent !== "Curator note");
    const note = words.nextNode()!;
    const inPanel = ({ top, bottom }: DOMRect) =>
      top >= box(panel).top - 1 && bottom <= box(panel).bottom + 1;
    const firstLine = (text: Node) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      return range.getClientRects()[0];
    };
    return {
      video: inView(frame),
      shape: box(frame).width / box(frame).height,
      size: Math.round(Math.max(box(frame).width, box(frame).height)),
      panel: inView(panel),
      panelIsBeside: box(panel).left >= box(frame).right - 1,
      title: inPanel(box(title)),
      creator: inPanel(firstLine(creator)),
      note: inPanel(firstLine(note)),
      next: inView(next),
      nextInReach: next.contains(
        document.elementFromPoint(x + width / 2, y + height / 2),
      ),
      pageScrolls:
        document.documentElement.scrollHeight > window.innerHeight + 1,
    };
  }, shape);

for (const withMessage of [false, true])
  test(`a feed shows the whole video, whose it is, and the way on${withMessage ? ", with the longest message there is" : ""} (AC4)`, async ({
    page,
    context,
    baseURL,
  }) => {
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
      // In a window clearly wider than tall. The video is larger that way.
      const beside = width / height >= 5 / 4;
      // A phone on its side is lower than the windows this is promised for. Under a long message, everything there
      // is small, and the panel is a line that scrolls.
      const low = height < 400;
      for (const shape of ["landscape", "vertical"] as const) {
        const seen = await look(page, shape);
        const where = `${width} × ${height}, ${shape}: ${JSON.stringify(seen)}`;
        expect(seen, where).toMatchObject({
          video: true,
          panel: true,
          panelIsBeside: beside,
          next: true,
          nextInReach: true,
          pageScrolls: false,
        });
        if (!withMessage || !low) expect(seen.title, where).toBe(true);
        if (!withMessage) expect(seen.creator, where).toBe(true);
        if (!withMessage && !low && (beside || height >= 760))
          expect(seen.note, where).toBe(true);
        expect(seen.shape, where).toBeCloseTo(
          shape === "landscape" ? 16 / 9 : 9 / 16,
          1,
        );
        expect(seen.size, where).toBeGreaterThanOrEqual(low ? 100 : 120);
      }
    }
  });
