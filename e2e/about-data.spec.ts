import { expect, test } from "@playwright/test";
import { signIn } from "./auth";
import { applyStub } from "./screenshots/catalog";

// /about/data says it is the whole picture. When this finds something else in the browser, the page has to name it
// (docs/design/privacy-notice.md §4.2), and so does the inventory in docs/specs/privacy-notice.md.

test("everything the site leaves in the browser is named on the data page", async ({
  page,
  baseURL,
}) => {
  const left = async () => {
    const cookies = await page.context().cookies();
    const stored = await page.evaluate(() => [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage),
    ]);
    return [...cookies.map(({ name }) => name), ...stored].sort();
  };
  const loginSoftware = ["authjs.callback-url", "authjs.csrf-token"];
  const suggestions = "wikiplus.candidates.Q189603";

  await applyStub(page, "suggestions");
  await page.goto("/topic/Cellular%20respiration/");
  await expect.poll(left).toEqual([...loginSoftware, suggestions]);

  await page.goto("/about/data/");
  await page.getByRole("button", { name: "Switch to dark skin" }).click();
  await signIn(page, baseURL);
  await page.goto("/contribute/?qid=Q189603");
  await page.getByLabel(/Context note/).fill("Half a note.");
  await expect
    .poll(left)
    .toEqual([
      ...loginSoftware,
      "authjs.session-token",
      "wikiplus-skin",
      suggestions,
      expect.stringContaining("wikiplus.clip-draft."),
    ]);
});

test("every other site a reader's browser asks for something is named there, too", async ({
  page,
}) => {
  const asked = new Set<string>();
  page.on("request", (request) => asked.add(new URL(request.url()).hostname));
  await applyStub(page, "suggestions");
  await page.goto("/recent/");
  await page.goto("/topic/Cellular%20respiration/");
  // The search for suggested videos, and the picture of one.
  await expect
    .poll(() => [...asked])
    .toEqual(expect.arrayContaining(["www.googleapis.com", "i.ytimg.com"]));
  const named =
    /^(localhost|www\.googleapis\.com|i\.ytimg\.com)$|\.(wikipedia|wikimedia|wikidata)\.org$|\.(tiktok|tiktokcdn|instagram|cdninstagram)\.com$/;
  expect([...asked].filter((site) => !named.test(site))).toEqual([]);
});
