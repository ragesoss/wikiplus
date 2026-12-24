import { test, type Page } from "@playwright/test";
import {
  SCENES,
  VIEWPORTS,
  applyStub,
  applySkin,
  signInPage,
  waitForSignedIn,
  sceneViewports,
  sceneAuth,
  sceneSkins,
  shotName,
  type Clip,
  type Viewport,
} from "./screenshots/catalog";

// Standard PR screenshot matrix (driven by scripts/dev/shots.sh — NOT a bare `yarn test:e2e`).
// This is a THIN DRIVER: every surface/state lives as a `Scene` in e2e/screenshots/catalog.ts, and
// this file just expands each scene over its viewports × auth states into capture tests. To add a
// shot, add a scene to the catalog — never edit this file.
//
// These are CAPTURES, not assertions, so they MUST NOT run in the normal CI e2e gate (they'd be
// no-assertion "tests" that only slow it down). They self-SKIP unless `SHOTS=1` is set, which
// scripts/dev/shots.sh does. The ONE assertion they make is the signed-in guard: a `*-logged-in`
// capture FAILS LOUDLY (waitForSignedIn) if the client session didn't resolve a numeric
// contributorId, so a silently logged-out "logged-in" shot can never reach the gallery (#109).
//
// Subsetting is by Playwright `--grep` on the `@scene:<id>` / `@group:<slug>` tags embedded in the
// test titles (the wrapper maps --scene / --group / --focus + the --home/--topic/--notfound aliases
// to those). Output dir comes from `SHOTS_OUT` (default `screenshots/standard`, gitignored).

const ENABLED = !!process.env.SHOTS;
const OUT = process.env.SHOTS_OUT || "screenshots/standard";

/** Normalize a group name into a stable `--grep`-able tag, e.g. "Topic · header" → "topic-header". */
function groupSlug(group: string): string {
  return group
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Wait until every picture has loaded or failed (3 s at most). One far down the page only starts to load
 *  when it is near the screen, so a full-page shot would show it half way. */
async function settlePictures(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const pending = Array.from(document.images).filter((image) => !image.complete);
    const settled = pending.map(
      (image) =>
        new Promise((resolve) => {
          image.addEventListener("load", resolve, { once: true });
          image.addEventListener("error", resolve, { once: true });
          image.loading = "eager";
        })
    );
    await Promise.race([
      Promise.all(settled),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  });
}

/** Frame and write one shot. Rect clips are clamped to the live viewport width (so a full-width
 *  slim-bar rect works at every viewport without overflowing the narrow ones). */
async function capture(page: Page, path: string, clip: Clip, viewportWidth: number): Promise<void> {
  await settlePictures(page);
  if (clip === "fullPage") {
    await page.screenshot({ path, fullPage: true });
  } else if (clip === "viewport") {
    await page.screenshot({ path });
  } else if (typeof clip === "string") {
    // Cut out of the whole page, so that nothing scrolls: the header would collapse, which moves the page
    // under the frame, and it would cover the top of a tall element.
    const box = await page.locator(clip).first().evaluate((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      const x = Math.floor(left + window.scrollX);
      const y = Math.floor(top + window.scrollY);
      return {
        x,
        y,
        width: Math.ceil(right + window.scrollX) - x,
        height: Math.ceil(bottom + window.scrollY) - y,
      };
    });
    await page.screenshot({ path, fullPage: true, clip: box });
  } else {
    await page.screenshot({
      path,
      clip: { ...clip, width: Math.min(clip.width, viewportWidth) },
    });
  }
}

async function defaultReady(page: Page): Promise<void> {
  await page.locator("header.header-shared").waitFor();
  await page.waitForTimeout(300);
}

for (const scene of SCENES) {
  test.describe(`${scene.label} @scene:${scene.id} @group:${groupSlug(scene.group)}`, () => {
    test.skip(!ENABLED, "screenshot capture — run via scripts/dev/shots.sh");

    for (const viewport of sceneViewports(scene)) {
      for (const auth of sceneAuth(scene)) {
        for (const skin of sceneSkins(scene)) {
          const skinSuffix = skin === "light" ? "" : ` ${skin}`;
          const title = `${viewport} ${auth === "in" ? "logged-in" : "logged-out"}${skinSuffix}`;
          test(title, async ({ page, baseURL }) => {
            await applyStub(page, scene.stub ?? "plain");
            // Loading/error scenes stall or fail a flow BEFORE navigation so the capture lands on
            // the pending/error face (the `prepare`/`ready` hooks run post-goto, too late to block
            // the initial fetch).
            if (scene.setup) await scene.setup(page);
            if (auth === "in") await signInPage(page, baseURL);
            // Select the skin via its cookie (mirrors the pre-paint bootstrap in app/layout.tsx)
            // BEFORE navigation, so the page renders the skin from first paint with no flash.
            await applySkin(page, skin, baseURL);

            const { width, height } = VIEWPORTS[viewport as Viewport];
            await page.setViewportSize({ width, height });
            await page.goto(scene.route);

            // The loud signed-in guard (#109): fail rather than capture a logged-out "logged-in" shot.
            if (auth === "in") await waitForSignedIn(page);

            if (scene.ready) await scene.ready(page);
            else await defaultReady(page);
            if (scene.prepare) await scene.prepare(page);

            await capture(
              page,
              `${OUT}/${shotName(scene, viewport, auth, skin)}.png`,
              scene.clip ?? "fullPage",
              width
            );
            if (scene.restore) await scene.restore(page);
          });
        }
      }
    }
  });
}
