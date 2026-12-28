import { expect, test, type Page } from "@playwright/test";
import { stubCommon } from "./fixtures";

// One YouTube search for everyone (docs/specs/shared-video-search.md), the whole way: the browser asks the real
// server, and only YouTube is stood in for (e2e/server-stand-in.cjs).

const TARDIGRADE = { title: "Tardigrade", qid: "Q5194" };
/** What its first and only search finds, whichever test gets there first. */
const FOUND = "Tardigrade, search 1";
/** YouTube refuses to search for this one. */
const AXOLOTL = { title: "Axolotl", qid: "Q26470" };

async function open(page: Page, topic: { title: string; qid: string }) {
  await stubCommon(page, { wikidata: {}, resolve: () => topic });
  await page.route("**/api/candidates**", (route) => route.continue());
  await page.route("**/api/rest_v1/page/html/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<section data-mw-section-id="0"><p>${topic.title} is an animal.</p></section>`,
    })
  );
  await page.route("https://i.ytimg.com/**", (route) => route.abort());
  await page.goto(`/topic/${topic.title}/`);
}

test("visitors share a search, also while YouTube refuses more", async ({ browser }) => {
  const visit = async (topic: typeof TARDIGRADE) => {
    // A browser that hasn't been here before.
    const page = await browser.newPage();
    await open(page, topic);
    return page;
  };
  const first = await visit(TARDIGRADE);
  await expect(first.getByText(FOUND)).toBeVisible();

  const refused = await visit(AXOLOTL);
  await expect(
    refused.getByText(
      "wiki+ has used up its YouTube searches for now. Suggestions should be back by tomorrow."
    )
  ).toBeVisible();
  await expect(refused.getByRole("button", { name: "Try again" })).toHaveCount(0);

  const second = await visit(TARDIGRADE);
  await expect(second.getByText(FOUND)).toBeVisible();
});

test("the browser doesn't get the YouTube key", async ({ page }) => {
  const answers: Promise<string>[] = [];
  page.on("response", (response) => {
    if (["document", "script", "fetch"].includes(response.request().resourceType()))
      answers.push(response.text());
  });
  await open(page, TARDIGRADE);
  await expect(page.getByText(FOUND)).toBeVisible();
  const everything = (await Promise.all(answers)).join();
  expect(everything).toContain("/api/candidates");
  expect(everything).toContain(FOUND);
  expect(everything).not.toContain("e2e-youtube-key");
});
