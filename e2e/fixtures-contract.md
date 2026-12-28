# e2e fixture contract (issue #47)

The Playwright suite runs against the **real Node SSR server** (`yarn build && yarn start`, per
`playwright.config.ts`) — not a mocked app. The sandbox has **no network egress**, so every external
HTTP call the app makes is intercepted with `page.route(...).fulfill(...)` and answered with a
deterministic, *complete* shape. "Complete" means: the fields the app actually reads, in the shape it
reads them — not just enough bytes to pass by accident. A stub that under-feeds a correct read path
sends the Topic page to its resolve-error / empty state and reds the whole core loop.

The shared builders live in **`e2e/fixtures.ts`** (`stubCommon`, `actionApiBody`, `wikidataBody`,
`candidatesBody`, `RESP_YT_ITEMS`). The sign-in helper is **`e2e/auth.ts`**; the ephemeral seeded DB is
**`e2e/db-server.ts`** (booted in `e2e/global-setup.ts`). **Keep this doc and `fixtures.ts` in
lock-step** — a new spec should be able to write conformant stubs from this doc alone.

---

## Environment the webServer needs (set in `playwright.config.ts` → `webServer.env`)

As of issue #45 the data layer is **shared Postgres reached through Server Actions**, and as of issue
C contribution is **auth-gated**. The real server build therefore needs:

| Var | Why | How it's supplied |
| --- | --- | --- |
| `DATABASE_URL` | `store.*` Server Actions read/write Postgres. Without it every store call rejects and the Topic page never resolves. | `e2e/global-setup.ts` boots an **ephemeral, seeded** Postgres (system `initdb`/`pg_ctl`), applies `yarn db:migrate` (the deploy path), and points the webServer at it. Seed = the three demo topics + the curated Photosynthesis clips (`lib/db/seed.ts`). |
| `AUTH_SECRET` | Auth.js v5 errors `MissingSecret` at startup without it; it also signs the JWT the sign-in helper mints. | Fixed throwaway secret, shared via `E2E_AUTH_SECRET` in `e2e/db-server.ts`. |
| `NODE_OPTIONS` | Saving a topic makes the **server** ask Wikipedia what the article is called (`lib/server/wikipedia.ts`), and looking for suggested videos makes it ask YouTube (`lib/server/youtube.ts`). `page.route` never sees either. | Loads `e2e/server-stand-in.cjs` into the server process (§6, §7). |
| `NEXT_PUBLIC_YOUTUBE_API_KEY` | Read at **build time**. With it, topics look for suggested videos (then the answer is stubbed, §5). Without it, suggestions are always empty and the empty-state tests can't see candidates. | A placeholder. No test reaches YouTube. |

---

## Routes & required response shapes

### 1. `www.wikidata.org/w/api.php` — QID → enwiki title
Consumed by `qidToTitle` (`lib/wiki/article.ts`) on the `?qid=` route. Reads
`entities[QID].sitelinks.enwiki.title`.

```jsonc
{ "entities": { "Q11982": { "sitelinks": { "enwiki": { "title": "Photosynthesis" } } } } }
```
Builder: `wikidataBody({ Q11982: "Photosynthesis" })`.

### 2. `en.wikipedia.org/w/api.php` — title → canonical title + pageid + displaytitle + QID
Consumed by `resolvePage` (`lib/wiki/article.ts`) on the `/topic/<Title>/` route. **`resolvePage`
treats a page with no `pageid` (or a `missing` flag) as UNRESOLVED** and returns all-null — which
sends the route to its not-found / resolve-error state. So a stub returning only
`pageprops.wikibase_item` (the old shape) breaks every unseeded title.

Required per page (`query.pages["1"]`): **`pageid`** (presence marks it as existing) and **`title`**
(canonical, keys URL/slug/store/fetch). Read when present: **`displaytitle`** (rendered heading,
defaults to `title`) and **`pageprops.wikibase_item`** (the under-the-hood store key).

```jsonc
{ "query": { "pages": { "1": {
  "pageid": 1, "ns": 0,
  "title": "Photosynthesis", "displaytitle": "Photosynthesis",
  "pageprops": { "wikibase_item": "Q11982" }
} } } }
```
Builder: `actionApiBody({ title: "Photosynthesis", qid: "Q11982" })` (optional `displaytitle`).

### 3. `en.wikipedia.org/api/rest_v1/page/html/<Title>` — Parsoid article HTML
Consumed by `fetchFullArticle` (`lib/wiki/article.ts`). Returns **`text/html`** — the Parsoid section
stream the app sanitizes (DOMPurify), link-rewrites, and walks into lead + sections. This stub is
**spec-specific** (each spec ships its own fixture HTML for what it asserts), so `stubCommon` does NOT
register it — the caller adds its own `page.route("**/api/rest_v1/page/html/**", …)`. Marker shapes the
app reads: `<section data-mw-section-id>`, `h2/h3/h4` headings, `sup.mw-ref`/`.mw-cite-backlink`
citations, `table.infobox` / `table.wikitable`, `img.mwe-math-fallback-image-*`, `.hatnote`.

### 4. `en.wikipedia.org/w/rest.php/v1/search/title` — typeahead completions
Consumed by `fetchTopicSuggestions` (`lib/wiki/suggest.ts`). Reads `pages[].title` and optional
`pages[].description`. Used only by the navbar-search spec (`topic-search.spec.ts`), which keeps its
own query-filtered stub.

```jsonc
{ "pages": [ { "title": "Catalonia", "description": "autonomous community in Spain" } ] }
```

### 5. `/api/candidates?title=<Title>` — suggested videos
Consumed by `youtubeSource.search` (`lib/candidates/youtube.ts`) once there is a key (see env above). wiki+'s own
server answers with `RawCandidate[]` (`lib/candidates/types.ts`), or with **503** when YouTube's searches are used up.
The pipeline (`lib/candidates/`) then dedups, section-matches, and caps the **General** band at 5.

Builder: `candidatesBody([...])`, from what YouTube found. `RESP_YT_ITEMS` is a fixed 5-item set whose captions share
no section keyword → all 5 land in the General band → exactly "5 auto-suggestions" (backs the count assertions).

### 6. The server's question to Wikipedia — title → title + QID + short description
Asked by `upsertTopicAction` through `lib/server/wikipedia.ts`, at the same address as §2, when a save would
make a topic or change its title or short description. `e2e/server-stand-in.cjs` answers it from **one table,
title → QID**. **A spec in which somebody signed in opens or curates a topic that isn't in the seed data needs a
line there**, with the QID its own §2 stub gives. Without one, the stand-in answers "no such article" as Wikipedia
does, the topic isn't made, everything saved about it fails, and the test's output names the title. For
"Cellular respiration", which is in the seed data, no answer ever comes: its record stays as it is.

### 7. The server's question to YouTube — title → videos
Asked by `/api/candidates` through `lib/server/youtube.ts` when there is no answer to share yet. Only
`shared-search.spec.ts` lets the browser's question (§5) through to the server. `e2e/server-stand-in.cjs` answers
with one video per search, numbered, and refuses "Axolotl" as YouTube does when its daily limit is used up. After
that, the server doesn't ask again for the rest of the run.

---

## Signed-in tests (issue C gate)

The contribute entry points (**Add / Curate / Dismiss**) are auth-gated: a logged-out click opens the
`LoginPromptDialog`, not the real modal / a real dismiss. Tests that assert the **real** Add modal,
Curate modal, or dismiss-decrement call `signIn(page, baseURL)` (from `e2e/auth.ts`) **before**
`page.goto`. `signIn` mints the exact Auth.js v5 JWT session cookie the server trusts (via the app's
own `@auth/core/jwt.encode`, salted by the cookie name, signed with `AUTH_SECRET`) for the e2e
contributor row seeded in `db-server.ts`. This is a test **precondition** — it exercises no OAuth flow.
The dismiss test uses a topic on which **no other test counts suggestions**, because a dismissal is saved
in the shared DB for everyone — no cross-test contamination under `fullyParallel`.

## Robust assertions against the article body

The article HTML is injected via `dangerouslySetInnerHTML` and React **re-renders** it shortly after
first paint (scroll-sync state, table-overflow flag, candidate load). A one-shot
`locator.evaluate(el => getComputedStyle(el)…)` / `boundingBox()` can read a **detached** old node and
report empty/null. Prefer **re-resolving** assertions: `toHaveCSS`, `toHaveAttribute`, or `expect.poll`
that reads the box/handle fresh each attempt. The scroll-sync `.sec.active` highlight is rAF-debounced
and needs **real wheel events** (scroll the heading into view, then `page.mouse.wheel` in a small loop)
— a single synthetic `scrollIntoViewIfNeeded` jump won't trip it.
