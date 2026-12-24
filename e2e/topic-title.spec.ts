import { expect, test } from "@playwright/test";
import { signIn } from "./auth";
import { wikidataBody } from "./fixtures";

// A new topic needs its Wikipedia article (docs/specs/ux-joy-pass.md AC43). The server finds out that there is none,
// and a production build keeps an error's words from the browser. So this takes one: the page must still know
// that trying again can't work.
test("an ID whose title leads to no article is told as such, and the note stays", async ({
  page,
  baseURL,
}) => {
  await signIn(page, baseURL);
  await page.route("https://www.wikidata.org/**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: wikidataBody({ Q999999: "A title without an article" }),
    }),
  );
  await page.goto("/contribute/?qid=Q999999");
  await page
    .getByLabel("Video URL")
    .fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  const note = page.getByLabel(/Context note/);
  await note.fill("Mostly fact.");
  await page.getByRole("button", { name: "Add clip" }).click();
  await expect(
    page
      .getByRole("main")
      .getByText(
        "No Wikipedia article matches that QID — check it and try again.",
      ),
  ).not.toHaveCount(0);
  await expect(note).toHaveValue("Mostly fact.");
});
