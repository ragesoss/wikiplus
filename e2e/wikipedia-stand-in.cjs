// Answers what the SERVER asks Wikipedia, in the browser tests and the screenshot gallery.
//
// `page.route` answers what the browser asks. The server's own question (lib/server/wikipedia.ts) never passes
// the browser, so playwright.config.ts loads this file into the server process, ahead of the app, and the app
// knows nothing of it. A spec in which somebody signed in opens or curates a topic that isn't in the seed data
// needs that topic's article here, under the ID the spec's own stubs give it (e2e/fixtures-contract.md).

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

const API = "https://en.wikipedia.org/w/api.php";
const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin + url.pathname !== API) return realFetch(input, init);
  const title = url.searchParams.get("titles");
  if (title === NO_ANSWER)
    return new Promise((_, reject) => {
      const { signal } = init;
      signal.addEventListener("abort", () => reject(signal.reason));
    });
  const wikibase_item = ARTICLES[title];
  if (!wikibase_item)
    console.error(`e2e/wikipedia-stand-in.cjs has no article "${title}".`);
  const page = wikibase_item
    ? { pageid: 1, ns: 0, title, pageprops: { wikibase_item } }
    : { ns: 0, title, missing: "" };
  return Response.json({ query: { pages: { 1: page } } });
};
