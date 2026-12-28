import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { signIn } from "./auth";
import { e2eDatabaseUrl } from "./db-server";
import { stubCommon, wikidataBody } from "./fixtures";

// A topic is called what Wikipedia calls it (docs/specs/ux-joy-pass.md AC43). What takes a production build and a real
// database is here, the rest in test/topic-title.test.ts.

const sql = postgres(e2eDatabaseUrl());
test.afterAll(() => sql.end());

/** Somebody no other test knows, because the write limit and the watchlist are each person's own. */
async function signInAs(handle: string, page: Page, baseURL?: string) {
  const [{ id }] =
    await sql`INSERT INTO contributor (handle) VALUES (${handle}) RETURNING id`;
  await signIn(page, baseURL, handle, id);
  return id;
}

/** Opens a topic whose article has a short description that isn't on record, and gives the save that follows. */
async function openChanged(page: Page, title: string, qid: string) {
  await stubCommon(page, { wikidata: {}, resolve: () => ({ title, qid }) });
  await page.route("**/api/rest_v1/page/html/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<section><div class="shortdescription">Its new short description</div><p>The lead.</p></section>',
    }),
  );
  const save = page.waitForRequest((request) =>
    Boolean(request.postData()?.includes("Its new short description")),
  );
  await page.goto(`/topic/${title.replace(/ /g, "_")}/`);
  return save;
}

test("a renamed article's topic gets the new title", async ({
  page,
  baseURL,
}) => {
  const qid = "Q900000003";
  await sql`INSERT INTO topic (wikidata_qid, title) VALUES (${qid}, 'Cell shrinking')
    ON CONFLICT (wikidata_qid) DO UPDATE SET title = EXCLUDED.title`;
  await signInAs("Renamer", page, baseURL);
  await openChanged(page, "Plasmolysis", qid);
  await expect
    .poll(() => sql`SELECT title FROM topic WHERE wikidata_qid = ${qid}`)
    .toEqual([{ title: "Plasmolysis" }]);
});

test("a topic on record can be curated at once while Wikipedia doesn't answer the server", async ({
  page,
  baseURL,
}) => {
  await signInAs("Watcher", page, baseURL);
  await openChanged(page, "Cellular respiration", "Q189603");
  // The server gives Wikipedia five seconds.
  const saved = page.waitForResponse(
    (response) => response.request().postData() === '["Q189603",true]',
    { timeout: 4000 },
  );
  await page.getByRole("button", { name: /^Watch topic/ }).click();
  expect((await saved).ok()).toBe(true);
});

test("the write limit holds for saves that arrive at the same moment", async ({
  page,
  baseURL,
}) => {
  const id = await signInAs("Rusher", page, baseURL);
  await sql`INSERT INTO write_event (contributor_id, kind) SELECT ${id}, 'upsert' FROM generate_series(1, 57)`;
  // From here on, writing one down takes a moment, so saves that didn't take turns would all see the same count.
  await sql.unsafe(`
    CREATE FUNCTION a_moment_${id}() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN PERFORM pg_sleep(0.05); RETURN NEW; END $$;
    CREATE TRIGGER a_moment_${id} BEFORE INSERT ON write_event
      FOR EACH ROW WHEN (NEW.contributor_id = ${id}) EXECUTE FUNCTION a_moment_${id}();
  `);
  // The page's own save is the 58th. A script copies it, and two more fit.
  const save = await openChanged(page, "Cellular respiration", "Q189603");
  const copy = { headers: save.headers(), data: save.postData()! };
  await Promise.all(
    Array.from({ length: 10 }, () => page.request.post(save.url(), copy)),
  );
  expect(
    await sql`SELECT count(*)::int FROM write_event WHERE contributor_id = ${id}`,
  ).toEqual([{ count: 60 }]);
});

// The server finds out that there is no article, and a production build keeps an error's words from the browser. The
// page must still know that trying again can't work.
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
