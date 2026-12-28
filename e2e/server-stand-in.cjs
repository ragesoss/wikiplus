// Answers what the SERVER asks Wikipedia and YouTube, in the browser tests and the screenshot gallery.
//
// `page.route` answers what the browser asks. The server's own questions (lib/server/wikipedia.ts,
// lib/server/youtube.ts) never pass the browser, so playwright.config.ts loads this file into the server process,
// ahead of the app, and the app knows nothing of it (e2e/fixtures-contract.md, §6 and §7).

// ── Wikipedia: what is this article called? ──
// A spec in which somebody signed in opens or curates a topic that isn't in the seed data needs that topic's
// article here, under the ID the spec's own stubs give it.

/** Article title → Wikidata ID. Any other title leads to no article, and the test's output names it. */
const ARTICLES = {
  Cat: "Q146",
  Osmosis: "Q170165",
  Plasmolysis: "Q900000003",
  Tonicity: "Q900000001",
  Turgor: "Q900000002",
};

/** For this title no answer comes, as when the server can't reach Wikipedia. */
const NO_ANSWER = "Cellular respiration";

async function wikipedia(url, { signal }) {
  const title = url.searchParams.get("titles");
  if (title === NO_ANSWER)
    return new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason));
    });
  const wikibase_item = ARTICLES[title];
  if (!wikibase_item)
    console.error(`e2e/server-stand-in.cjs has no article "${title}".`);
  const page = wikibase_item
    ? { pageid: 1, ns: 0, title, pageprops: { wikibase_item } }
    : { ns: 0, title, missing: "" };
  return Response.json({ query: { pages: { 1: page } } });
}

// ── YouTube: which videos are there for this title? ──
// Nearly every spec answers the browser itself (`stubCommon`), so nothing gets this far. shared-search.spec.ts lets
// its questions through.

/** YouTube refuses to search for this title, as when the daily limit is used up. */
const REFUSED = "Axolotl";
let searches = 0;

async function youtube(url) {
  const title = url.searchParams.get("q");
  if (title === REFUSED) {
    const errors = [{ domain: "global", reason: "rateLimitExceeded" }];
    const error = { code: 429, message: "Quota exceeded.", errors };
    return Response.json({ error }, { status: 429 });
  }
  searches++;
  const snippet = { title: `${title}, search ${searches}`, channelTitle: "A channel" };
  return Response.json({ items: [{ id: { videoId: `search-${searches}` }, snippet }] });
}

const SITES = {
  "https://en.wikipedia.org/w/api.php": wikipedia,
  "https://www.googleapis.com/youtube/v3/search": youtube,
};
const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const site = SITES[url.origin + url.pathname];
  return site ? site(url, init) : realFetch(input, init);
};
