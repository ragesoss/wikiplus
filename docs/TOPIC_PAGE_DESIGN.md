# wiki+ — Topic Page Design Direction

The design for the core Topic page. The reference mockup is **`mockups/inline-indigo-sync.html`** —
the committed layout/interaction model with the committed **"Indigo Press" plus identity** (see
*Plus visual identity* below). The structure, interaction model, and color system below are the
committed direction; finer visual details are refined during implementation.

## The two worlds

A Topic page presents two deliberately contrasting visual languages, split by column:

- **"Wiki" (left column)** — the real Wikipedia article, styled to look like Wikipedia:
  serif title and section headings with hairline rules, sans-serif body, blue wikilinks, and
  right-floated captioned figures (Wikimedia Commons images). The article is **never disrupted**
  by video — it reads as the encyclopedia.
- **"＋plus" (right column)** — everything wiki+ adds, in a colorful, playful, short-form-video
  visual language (the "Indigo Press" treatment — see *Plus visual identity*). Practicality,
  usability, and accessibility are the baseline (contrast, focus states, keyboard support,
  text-labeled signals — never color alone).

The wordmark is **one seam-aligned lockup straddling the column divider** (not two separate
per-column labels): a single `wiki | plus` mark whose internal seam — where the serif "Wiki" ends
and the indigo "+" block begins — lands on the **real article↔plus column divider**, so the lockup
labels the two columns *by position*: "Wiki" sits over the article column and "＋plus" over the plus
rail because the seam is on the boundary between them. It is the shared "Daylight Projector"
header — the same `HeaderProjector` lockup the landing page uses, with its seam driven onto the
measured gutter centre at `≥ lg`; below `lg` the columns stack and the lockup carries its split
within itself. See `VISUAL_IDENTITY.md` §6.0 and `docs/design/shared-header.md`.

> **Implementation note (per ARCHITECTURE).** The article body is fetched and rendered
> **client-side** from Wikipedia (sanitized), and its **wikilinks resolve to internal wiki+
> topics** (`/topic/…`), not out to Wikipedia.

## Plus visual identity — "Indigo Press"

The ＋plus side has a bold, editorial "zine" treatment, recolored from the **Wiki Education
Dashboard** brand palette so wiki+ reads as part of that brand world. Defining traits:

- **Light, editorial cards** — white/very-light panels with **2px ink (`#2C2C2C`) borders and
  solid offset drop-shadows**, big numerals for counts, chunky count tags, color-blocked panels,
  and bold oversized display headings on plus blocks.
- **Indigo-dominant**; gold is the sparing accent. The ＋plus header label, the **wiki+ panel** (see
  *Two infoboxes*), and the General band are **indigo `#676EB4`** color-blocks; count numerals/tags
  are indigo. Gold (`#E5AB28`) is the highlight accent (the header wordmark, the hero marker — see
  `VISUAL_IDENTITY.md`): it may carry functional emphasis where it earns prominence, but is never a
  color-block fill and never the sole carrier of a signal (pair it with text or shape — the AA rule).
- **Brand fonts**: headings **Source Sans Pro**, body **Open Sans** (the dashboard's fonts).
  The Wiki side keeps its serif Wikipedia look — the two type systems reinforce the two worlds.

### Brand palette (from the WikiEdu Dashboard `_variables.styl`)

| Role | Hex |
|------|-----|
| Indigo (primary) | `#676EB4` |
| Deep violet | `#5248AF` |
| Teal ("sprout") / dark | `#2A8270` / `#1F6757` |
| Action blue | `#1F6F95` |
| Red (warning) | `#C44949` |
| Inks | `#2C2C2C` / `#595959` / `#717171` |
| Light bg / borders | `#F7F7F7` · `#F0F1F3` / `#D9D9D9` |

Gold (`#E5AB28`) is the palette's **accent / highlight** color: used sparingly — in a lighter,
desaturated form for the header wordmark (see `VISUAL_IDENTITY.md`), and at full strength for small
functional accents that earn prominence (e.g. the hero marker). It stays subordinate to indigo's
dominant brand color, is never a color-block fill, and never the sole carrier of a signal (pair it
with text or shape — the AA rule).

### Fact-vs-opinion signal (chips)

Each clip's accuracy/stance is shown as a **text-labeled chip** (never color alone), color-coded:

- **Accurate** → teal `#2A8270`
- **Accurate with a caveat** (simplified / condensed / exam-framed / big-picture / fast-paced) → action blue `#1F6F95`
- **Opinion / anecdotal / teaching-context / classroom** → red `#C44949`
- **Stance** chip (Explainer / Short / Demonstration / Classroom …) → indigo `#676EB4`

The red carries a mild "caution/weigh-this" tone, not "error." Every chip must meet AA contrast.

**Names contain the words shown.** A control's accessible name contains the words it shows, unbroken, and
may add to them: "＋ Watch topic" is named "Watch topic — follow it in your watchlist". Someone who says
"click Watch topic" needs that. A name that rephrases the label breaks it.

**A button that saves keeps the focus.** Spread `whileSaving` (`lib/ui/whileSaving.ts`) on it instead of
setting `disabled`, which drops the keyboard focus to the top of the page. Only the button that was pressed
shows a busy word, the word names what is being saved ("Marking…", not "Reopening…"), and while it shows it
is the button's name. When the save moves the button elsewhere, as with the hero, the focus goes along.

**Signs survive high contrast.** Draw a sign as an SVG in `currentColor` (`PlayTriangle`), never from CSS
borders: high-contrast mode paints every border, and a triangle made of borders becomes a square, which
reads as "stop".

## Layout

A two-column layout from the top (article ~1fr, plus rail ~360px):

- **Left (article):** title + attribution ("From Wikipedia · CC BY-SA 4.0"), the lead, then the
  article body sections with their real headings, wikilinks, figures, and (per the
  article-fidelity feature) the **Wikipedia infobox** float-right at the top — see *Two infoboxes*
  below.
- **Right (plus rail):** the **wiki+ panel** (video / creator / curator counts) and the
  **Table of Contents** stay pinned (sticky) at the top of the column; the curated **section
  videos** below them flow in the page's own scroll. The rail is present from the very top.

### Two infoboxes — a naming disambiguation (do not conflate)

The Topic page has **two distinct "infobox" objects**; they live in different columns, in different
visual languages, and the docs name them distinctly:

- **Wikipedia infobox** — the encyclopedia's *own* summary box (taxonomy, key facts, lead image),
  restored by the article-fidelity feature. It lives in the **left article column**, float-right at
  the top of the lead, and keeps **Wikipedia's visual language** (grey header rows, hairline
  borders) — it is part of "the Wiki world," never restyled into Indigo Press.
- **wiki+ panel** — wiki+'s *own* element in the **right rail**, and the first thing a reader
  meets on the plus side. It is a small **Indigo Press** card (hardbox border, offset shadow) with a
  thin indigo cap that carries no words, then one section for each thing it has to show, with one
  rule between sections and equal space above and below each one:
  - **Counts**, in a face for each state (see §"Three states"): the videos / creators / curators
    numerals (fully-curated); the same numerals plus a `{V} curated · {M} suggested` line (mixed); or
    a dashed, "provisional" box with the number of **uncurated videos** (empty). With nothing to count
    there are no counts, never a "0": the General band says it in words.
  - **Watch topic**, for every viewer. A signed-out press opens the login prompt.
  - **Mark topic complete / Reopen to suggestions**, for a signed-in curator.

  With no section to show, the panel isn't rendered. It has no Browse button and no add-a-video path
  (the videos and the ways to add one live in the General band), and no "synced" status or source
  provenance, which are internal plumbing for a reader.

  **When the topic's videos can't be read, the panel is the one place that says so:** "Couldn't load
  curated videos. The article is unaffected." with **Try again**. It is near the top at every width,
  while the rail sits below the whole article on a phone, so no band and no rail show with it. While it
  tries again it says "Loading curated videos…" and the button stays put; when the videos arrive, focus
  moves to the General band. Implemented in `components/topic/Infobox.tsx`; its doc-facing name is
  **the wiki+ panel**.

They **cannot collide**: at `lg+` they are in separate grid columns (the Wikipedia infobox floats
*within* the article column, the wiki+ panel is the right rail beyond the grid gap); below `lg` the
Wikipedia infobox stacks full-width in the article flow and the wiki+ panel sits in the collapsed
rail below it.

### Contents

At `≥ lg` the Table of Contents is a plain heading over an open list. Below `lg`, where everything
stacks, it is a **closed bar that opens in place** (`components/topic/Toc.tsx`): the word Contents, the
number of sections, and a chevron. The videos come right after it, and an open list would push them a
whole screen down.

- It stays the way the reader left it. Jumping to a section doesn't close it, because closing it would
  move the page under the jump.
- The bar and each row of the opened list are at least 44px tall, for a finger.
- It is part of the page, never a drawer or a bottom sheet.
- The **General** row is in the list only while there is a General band to jump to.

### The article stays in place

The article's own HTML goes on the page once and is left alone until the article itself changes.
Scrolling past a heading, voting, or a finished video search updates only what it is about, so a reader's
selected text, keyboard focus, and place in a wide table survive. `ArticleHtml`
(`components/topic/ArticleBody.tsx`) keeps this promise: it is memoized, and React rewrites the HTML of
any element that is handed a new object, so give it only values that stay the same between renders.

### First paint

The server sends the real header and the same skeleton the page shows while the article loads
(`components/topic/TopicLoading.tsx`), so nothing moves when the app starts. The skeleton doesn't show
the article's title, because the address may lead to a different canonical one. The tab's title comes from
the address on the server and becomes the article's display title once it loads. Neither one costs the
read path a request.

### The General strip — the one crossover

Immediately after the lead, a full-width **General strip** presents whole-topic videos that
don't map to a specific section. It is the **only** place plus content reaches into the Wiki
column, and is styled like a video-platform search row — **thumbnail-forward**, a quick visual
overview, horizontally scrollable.

**The thumbnail carries the tile — the reader-first calm bar.** The plus side is a serious,
reader-serving knowledge tool, never an ad-driven page; its reader surfaces stay **video-forward and
low-clutter**. The thumbnail is the dominant element on every General-strip tile (a true 16:9 frame
that scales with the tile width), with text and chrome kept minimal around it — most of what a
video-hungry visitor (especially logged-out) wants is the picture. **Suggested (unvetted candidate)
tiles are notably larger and the most minimal** — thumbnail + caption + creator credit, nothing more;
**curated tiles grow modestly and keep every trust signal** (the guardrail below). Tiles stay a
**uniform landscape frame** so the scroll row reads as an even band. This is a standing direction
refined across passes, not a one-time trim.

> **Guardrail — curation info is the value, never sacrificed for calm.** Curated clips always keep
> their context notes, fact-vs-opinion chips, and curator credit. Calm comes from larger thumbnails,
> trimming non-signal chrome, and not showing curator-only tools to readers who can't use them —
> never from cutting a curated trust signal.

**Curator-only tools recede for readers.** The **Find more** cluster on the band (Search TikTok /
Search YouTube / ＋ Add video) is a **curator** discovery aid (＋ Add video requires login). It renders
**only when signed in**; a logged-out reader never sees it, keeping their band calm and reader-first.

**Curated and suggested content coexist here, curated always first.** When a topic has
both curated general clips and general suggestions, the strip is one scroll row read left→right:
**every curated clip first** (full curated chrome, never capped — curation is the priority content),
then an inline **`Suggested · uncurated`** divider, then the **general suggestions capped at a
single named default (`GENERAL_SUGGESTION_DEFAULT = 8`)** with a trailing **`See N more`** control
that toggles only the suggestion overflow (a pure slice — no re-fetch/re-order). Curated and
suggestions are **never interleaved**. In curated states the band **leads with the video itself** —
no visible heading or count pill (the volume lives in the ＋plus overview card); an `sr-only` "General
videos" heading preserves heading navigation and the region's accessible name. Only the **empty** state
(0 curated) shows a visible heading — **`＋ Suggested videos`** + the `UNCURATED` pill + the unvetted
subtitle (the once-per-context unvetted signal). See §"Three states" below for the full model. The
heading is **one `<h2>` whose words change with the state**, so focus that was sent to it survives the
change.

**Moving through the row.** When the row overflows, a 44px square button sits at each end, level with
the thumbnails: `‹` ("Previous videos") and `›` ("More videos"). Each press moves by most of one window.
The button at an end the reader has reached goes away and hands its focus to the other one. The buttons
are for a mouse or trackpad at 768px and up: a finger swipes the row, and Tab brings each card into view,
the whole card and clear of `›` (`components/topic/StripRow.tsx`; a browser leaves a card where it is once a
sliver of it shows). A swipe, a wheel, or a press comes to rest with an item at the content edge. **Every item is a resting place**, including the Find more buttons that lead an
uncurated row: the row always opens at its beginning. It stays there when something comes in ahead of its
first item, such as those buttons, which arrive with the reader's session.

**One height.** The curated cards in the row share one height, with their notes lined up along the
bottom.

**Curated-tile anatomy.** A curated General tile and the section-anchored rail clip card carry the
**same** trust signals in the **same order**, so a reader can weigh a clip identically wherever they
meet it first. Top-to-bottom: thumbnail → held marking (only when held) → caption → creator handle ·
platform → a single row of **stance + accuracy chips followed by the upvote** (the upvote rides the
chips row as a chip-height outline **tag** — an action beside the filled signal chips, matched to
their height; never a separate footer control) → a **2-line context-note preview** → `context by
<curator>` (alone in the now-unpaired footer) → owner/reviewer manage rows. The chips are the standard fact-vs-opinion chips (see §"Fact-vs-opinion
signal" and `lib/curation/labels.ts` for their labels/colors — not restated here); they carry their
own AA-safe fills, so the indigo band behind them never touches the chip text. The note preview is
**clamped to two lines on a white panel with a 2px ink border** so its small body text clears AA
over the indigo `#676EB4` band (the same white-panel treatment the held pill uses) — small note body
text is **never** placed directly on the bare indigo band. The curator badge overlaps the panel's
lower-right border, and the note keeps enough space on its right that no words sit under it. The
preview is a hook only: the **full, untruncated note lives in the opened player**, and the whole
tile thumbnail is already the click-to-open affordance (no separate "read more" control). The caption is
plain text on every card: only the creator's name and platform lead off the site, and only when the
creator's address is known. Where the handle isn't known, the creator's name takes its place, on the
tiles and in the players (`lib/ui/creatorLine.ts`). The curated
tile's thumbnail grows modestly with the band (the calm bar above); all of its trust signals stay.

**Candidate-tile anatomy.** A suggested (candidate) General tile is deliberately the most minimal,
thumbnail-forward tile: **large thumbnail → 1–2 line caption → `@handle · platform` creator credit**,
plus the signed-in Curate / Not relevant controls — and **nothing else**. It carries **no note and no
chips** (CURATION §6) and **no per-tile match-reason line**: the per-clip "Why suggested" reason is
genuine information but not tile chrome, so it lives **one tap away in the opened player** (the mobile
player's *See context* reveal), not on the tile. The platform is already named on the thumbnail's
corner tag. The dashed/desaturated unvetted treatment is unchanged; the once-per-context unvetted
*signal* lives in the band header / `Suggested · uncurated` divider / rail set-header (§"Three
states"), never per card.

**The hero — one prominent must-watch clip (issue #158).** A curator may mark **one** curated
**general** clip as the topic's **hero**: a curator's "start here" signal for readers. The hero renders
**prominently at the front of the strip** — the **video bleeds** (a uniform 16:9 frame flush to the
band's content-box left edge, and its top/bottom when the hero is the band's first/last element, with
no card padding or border around it), and the **curation info is its own card docked to the video's
side** (right on ≥ sm, **below** on narrow), floating on the indigo on a white panel (so its body text
+ note clear AA), **not overlapping** the video — **above** the scroll row of the remaining (peer)
curated tiles + suggestions. The card carries a **gold ★ marker** in its upper-right (its shape + the
region's accessible label carry the meaning — never color alone) and **every standard trust signal**
(chips + the upvote tag, the context-note, `context by`, the held marking if held, owner/reviewer rows):
**prominence is placement only**, not a change to the clip's data or vouch. **At most one hero per
topic** — set/cleared by **any signed-in curator** via the **"★ Make hero" / "Unmark hero"** control
on curated general tiles (signed-in only; the server-side curator re-check is the security control,
and a candidate or section-anchored clip is ineligible). The hero **rides the topic read**, so a
**logged-out reader sees the prominence but no control** (issue #71 parity). Data model + the
at-most-one rule: `ARCHITECTURE.md` §"Data model" (`topic.hero_clip_id`).

**Curated player anatomy.** On **desktop (`≥ lg`)**, opening a curated clip — General
**or** section-anchored — opens the blocking `PlayerModal`, which renders a **curation block beneath
the video frame**: creator credit (links out) → held marking (only when held) → **stance + accuracy
chips** → the **full context-note text** → `context by <curator>` (links in to the curator profile;
the `@prototype` stub shows the non-linked "seed clip · no curator" label). The block sits on a light
surface inside the existing dialog focus trap, mirroring the rail card's reading order so the same
curated clip carries identical trust signals wherever a reader opens it (the parity goal). The video
frame's own states (autoplay-on-open iframe, the "can't be embedded" fallback) are unchanged; the
curation block renders below it either way. On **mobile (`< lg`)** the same curated clip opens the
**unified mobile player** instead (§"The unified mobile video player") — a non-modal, movable,
viewport-fit dock that shows the credit + chips with the full note one tap away. The curation block's
**content** is identical across both surfaces: it is the single shared `CurationBlock` source of
truth, so the note never forks between the modal and the dock.

**Logged-out reader model.** The Topic view distinguishes a **logged-out reader** from a
**signed-in curator** along one axis (`signedIn`). Browsing reads as reading: a logged-out reader's
tiles carry the trust signals that help weigh a clip but **no per-tile action control**, and the
invitation to participate relocates into the player, where it lands after the reader has watched.

- **Curated tiles (rail + General strip):** no upvote control. The upvote **count** stays as
  read-only social proof — a static, non-interactive, unfocusable label (e.g. "12 upvotes", the noun
  honestly pluralized); a clip with **count 0 shows no figure**. Muted-ink on the light rail card,
  white on the indigo band (no underline — that is the control's actionable cue).
- **Candidate tiles (rail + General strip):** watch-only — thumbnail (opens the pinned player /
  link-out per the embed split), caption, creator credit, and (in the rail) a source pill; **no
  per-tile match-reason line** (the "Why suggested" reason lives one tap away in the player) and **no
  Curate / Not relevant buttons**. The dashed/unvetted visual language is unchanged.
- **The two player CTAs** (logged-out only): the candidate **`PinnedPlayer`** carries a **"Curate this
  video"** button routing into the curate flow for that candidate; the curated **`PlayerModal`**
  carries a softer topic-level **"Log in to curate videos for this topic"** join nudge inside its
  curation block. Both route through the `curate` login gate.
- **An empty band** (no videos and no suggestions) carries the same topic-level **"Log in to curate
  videos for this topic"** button. It is the reader's one next step there. "Add a video" is never shown
  to a logged-out reader.
- **Signed in:** every surface is unchanged — the upvote toggle, candidate Curate / Not relevant, and
  owner/moderator rows stay exactly where they are, and the players gain no CTA.

## Clip placement: General vs. section-anchored

Curated videos divide into two buckets:

- **General** — whole-topic intros/overviews; shown in the General strip.
- **Section-anchored** — each tied to the article section it relates to; shown in the plus rail.

The **TOC shows a per-entry video count** (a "General" entry first, then each section with a
badge for how many videos are anchored there). Sections with no videos still appear as a normal
wiki TOC entry. **A row carries DUAL counts:** where a section (or the
General row) has both curated clips and suggestions, it shows **both** a **solid indigo `{c}`**
curated badge **and** a **dashed-outline violet `~{s}`** suggested badge, curated-first (matching
the body order). A row with only curated content shows the solid badge; only suggestions, the
dashed badge; neither, **no trailing badge** — the row shows just its title. Each badge carries an
`sr-only` word (`curated` / `suggested, unvetted`) so the meaning is in the accessible name, never
color or border-style alone.

## Interaction: active-section pairing

The article and the plus rail share the page's **one** vertical scroll — the rail is part of the
document flow, never a separate scroll region. As you read, the **active section** is paired across
the page:

- Scrolling the **article** highlights the active section's pairing — the section marker, the
  matching rail card, and the TOC entry — tracking the deepest heading past the reading line.
- Clicking a **TOC entry** or a card's **section link** jumps the article to that section (and
  marks it active).

Anchoring is at **section granularity**. The exact pairing mechanics (the reading-line threshold,
easing, mobile single-column fallback) are an implementation-phase detail.

## Three states: empty / mixed / fully-curated

A Topic page is **not** an all-or-nothing flip between "empty" and "curated." It derives **three
states** from two independent facts — the curated-clip count and the *remaining* (deduped)
suggestion count — and **renders both content types when they co-occur**:

- **empty** (0 curated, ≥1 suggestion) — the bootstrap state below.
- **mixed** (≥1 curated **and** ≥1 remaining suggestion) — the common middle of the curation curve:
  vetted clips **and** still-unvetted candidates render **together**, curated always first. This is
  the state the flywheel lives in; it must stay useful, not go dark after the first curation.
- **fully-curated** (≥1 curated, 0 remaining suggestions) — only curated content; **no** suggestion
  chrome anywhere (no divider, no "see more", no unvetted set header, no dashed/suggested counts).

**Derived `fully-curated` vs. the curator-set "marked complete".** The three states
above are **automatically derived** from the counts — `fully-curated` is reached *only* when the
candidate pool is empty (≥1 curated + 0 remaining suggestions), as a consequence of the pool, not a
curator's choice; it cannot apply at zero curated videos. Separately, a curator can mark a topic
**complete (closed to suggestions)** — an explicit, persisted topic-level flag
(`topic.closed_to_suggestions`) that **suppresses the suggestion layer by default for every viewer,
even when the derived state is `empty` or `mixed`** (so the page reads like `fully-curated`, and a
complete topic with zero curated videos reads as a near-plain article with a minimal General band).
It is **orthogonal** to the derived model: it does not rename or change the three states, only
suppresses their suggestion presentation; with the flag off, the derived behavior is exactly as
defined here. Any viewer (including logged-out) can opt back in for themselves with a session-local
**"show suggestions anyway"** reveal — a **card in the plus rail**, after the last curated rail card
(or the rail's first item when there are none), which also carries the calm "marked complete" note.
A complete topic with zero General-overview curated videos **omits the General band** (it has nothing
to show); the reveal's home is the rail. The signed-in curator's mark/reopen control lives at the foot
of the trimmed ＋plus Overview card (a thin indigo cap, no wordmark text, no Browse/Jump button). See
[`docs/specs/topic-complete.md`](specs/topic-complete.md),
[`docs/design/topic-complete.md`](design/topic-complete.md), and
[`docs/design/complete-toggle-rail.md`](design/complete-toggle-rail.md).

**Priority + ordering (owner-fixed).** Curated content always sorts and renders **before**
suggestions — in the General band (curated group → `Suggested · uncurated` divider → capped
suggestion group → `See N more`) and within a section's rail (curated `ClipCard`s → one-time
`CandidateSetHeader` → `CandidateCard`s). They are **never interleaved**; suggestions keep the
dashed/unvetted, visually-subordinate treatment.

**Section→General reflow (no deletion).** When a section-anchored suggestion loses its slot because
a curated clip occupies/takes priority in that section, it **folds back into the General suggestion
pool** (no special "I was moved" chrome — it reads as an ordinary General-pool suggestion, reachable
under `See N more` if it overflows the default). A suggestion is **never silently dropped** by
coexistence — only relocated and overflow-collapsed.

**No-churn stability (the bar).** Curating one suggestion changes **exactly one** video's state
(suggested→curated, deduped out via `curatedVideoKeys()`) and leaves every other suggestion's
identity, order, and on-screen position untouched — **no re-run of the candidate pipeline
(`suggestCandidates`), no reshuffle, no re-fetch**. Ordering is a **stable sort/filter over the
already-derived `liveCandidates`**. An optional, `prefers-reduced-motion`-gated cross-fade on the newly-curated tile is
polish over an already-stable layout; the stability is the contract, not the animation.

**Where the unvetted signal/counts live in mixed (once-per-context).** The once-per-context
discipline holds — **no per-card "SUGGESTED" badge** — and the copy introduces the suggestion
*subset*: the **wiki+ panel** carries the `{V} curated · {M} suggested`
two-count line (the volume signal for the topic); the **TOC** rows carry dual `{c}` + `~{s}` counts;
the **General-band divider** and the **rail `CandidateSetHeader`** ("The suggested videos below…")
introduce the suggestions to their right/below, not "this whole topic is unvetted." In
fully-curated the unvetted signal is **absent everywhere**.

### Empty / zero-curation state (the bootstrap)

Every topic starts with **zero curations**. The empty state still aims to be useful and to drive
the curation flywheel, by bootstrapping the plus side with **auto-suggested, clearly unvetted
candidates** plus prominent paths to curate. Crucially, the empty state must also serve a reader
who will **never** curate: the **suggested videos themselves lead**, right after the article's intro, so
curation framing stays a secondary invitation rather than the empty state's headline. Reference
mockup for the page layout: **`mockups/inline-indigo-empty-v2.html`**.

- **Auto-suggestion is multi-platform by design.** The General bar is populated automatically with
  candidates from a video search for the topic — **YouTube and TikTok** (and potentially other
  sources); the frontend treats all auto-candidates the same. Where a candidate's metadata
  (title/description/tags) matches a specific article section's keywords, that match **anchors the
  candidate to its section in the plus rail** (and increments that section's TOC suggestion count) —
  it is **not** rendered inside the article body. The Wiki column stays plus-free except for the one
  General-strip crossover; matching governs *where in the rail* a candidate is anchored, not whether
  it crosses into the article column. A section-matched candidate appears only in the plus rail,
  never inline under the section in the article body (consistent with §"Clip placement: General
  vs. section-anchored").
  - *MVP limitation (pragmatic, not a design choice):* only **YouTube** auto-suggestion is wired up
    at first, because TikTok lacks an easily-accessible search API (see ARCHITECTURE). TikTok
    auto-suggestion switches on when it becomes practical — the design already accommodates it.
- **Manual source paths (signed-in curators).** The **Find more** cluster — a **"Search TikTok"**
  button (and possibly other source buttons) that **launches TikTok (web/app) in a new window** for a
  manual search — is a curator discovery aid shown **only when signed in** (alongside ＋ Add video). It
  is the interim way TikTok content gets in; a logged-out reader doesn't see it, keeping their band
  calm and reader-first.
- **"Add video" (logged-in only).** Paste a **YouTube or TikTok share link** for a clip that
  auto-suggestion missed; we resolve its embed/metadata and start a curation.
- **Unvetted treatment.** Candidates are unmistakably distinct from curated clips: dashed (not
  solid) borders, no solid offset shadow, a desaturated/hatched thumbnail. No stance/accuracy chips
  yet. TOC badges show suggestion counts in a dashed/outline style, distinct from curated counts.
  - *The unvetted / auto-suggested signal reads **once per context**, never once per card.* It
    lives in exactly three places: the **wiki+ panel** (the dashed empty-state
    volume block — "{N} uncurated videos"; the word *uncurated* carries the unvetted meaning in text,
    and the panel names no source), the **General band header** ("Suggested
    videos · uncurated — auto-found
    candidates, not yet vetted"), and a **one-time "unvetted set" header** atop the rail candidate
    list ("Suggested · uncurated. Auto-found from {sources}. No context notes yet — a human hasn't
    reviewed these. Curate one to vouch for it."). There is **no per-card "SUGGESTED" badge** and
    **no repeated "Auto-suggested" / "no context yet" block** — the dashed container plus the
    once-per-context headers already carry the signal.
    - *In the **mixed** state these three locations introduce the suggestion
      subset, not the whole topic:* the wiki+ panel shows `{V} curated · {M} suggested`
      (the panel count IS the signal); the General-band signal is the inline
      `Suggested · uncurated` **divider** after the curated group (the band's own `<h2>` is
      `＋ General`); and the rail `CandidateSetHeader` reads "**The suggested videos below**
      are auto-found from {sources} — no context notes yet, not reviewed by a human. Curate one to
      vouch for it." Its gate is "≥1 rail suggestion" (independent of curated count), so it sits
      **between** the curated rail group and the suggestion rail group.
  - *Per-card, a candidate tile is thumbnail-forward and minimal* (see §"The General strip" →
    *Candidate-tile anatomy*): the large thumbnail, a 1–2 line caption, the creator credit, and — in
    the rail — a small **text-labeled source pill** (e.g. `YOUTUBE`) reading the candidate's own source
    (the multi-source hook so a mixed YouTube/TikTok set reads correctly without a redesign). The
    per-clip **match reason** (why *this* clip matched, e.g. *Mentions "light-dependent reactions" in
    description*) is genuine information but **not tile chrome** — it lives one tap away in the opened
    player, never on the card.
  - *The General band states the kind of content once and **defers the volume count** — no "N
    candidates" label; the topic-wide count lives once, in the wiki+ panel.*
- **Curation entry points.** For a **signed-in** curator every candidate carries **Curate** (opens
  "Curate this clip" — write the context note, set stance + accuracy, confirm the section; publishing
  turns it into a vetted curated clip) and **Not relevant** (rules it out). These on-card controls are
  a secondary path for triaging without opening the player (judging by caption + thumbnail, or
  batch-dismissing obvious mismatches; the per-clip match reason is in the player); the **in-player
  action row** carries the same two
  actions as the primary path once a clip is open (see §"The pinned candidate player"). Browsing is anonymous;
  **curating or adding a video requires login**. A **logged-out** reader sees watch-only candidate
  tiles (no Curate / Not relevant) and meets the curate invitation in the player instead — see
  §"Curated player anatomy" → *Logged-out reader model*.

### Empty state: no videos and no suggestions

When a topic has nothing at all, the General band says so once and offers one next step:

| Reader | Heading | Line | Next step |
|---|---|---|---|
| Signed out | ＋ No videos yet | If you know a good one, you can add it once you log in. | **Log in to curate videos for this topic** |
| Signed in | ＋ No videos yet | Search a platform, or add one by link. | Search TikTok ↗ · Search YouTube ↗ · **＋ Add video** |

- **Say it once.** The heading carries the message, so the line gives only the next step. There is no
  `UNCURATED` pill and no "auto-found candidates" line, because there are none; the wiki+ panel shows no
  "0"; and the rail isn't rendered.
- **Say it only when it is true:** the topic's videos were read, the search for suggestions has ended, and
  neither the band nor the rail has a video. The search can start only once the article is here, so until
  both have finished the page is still looking. The rules are pure functions in
  `app/topic/loading-state.ts`.
- **The search didn't get through** (offline, or YouTube doesn't answer). There may be suggestions
  after all, so a line under the heading says so, "We couldn't look for suggestions just now.", with **Try
  again**. A topic that has something to show doesn't mention it: suggestions are an extra.
- **The searches are used up.** YouTube allows 100 a day, for all visitors together. The line is then "wiki+ has
  used up its YouTube searches for now. Suggestions should be back by tomorrow." There is no **Try again**, because
  it couldn't help.
- **Every video belongs to a section.** A signed-in curator sees **＋ No general videos yet**, "Every
  video so far is tied to a section of the article.", and the same buttons. A reader sees no band.
- **The article isn't in Wikidata.** See *When Wikipedia can't be reached*.

## The pinned candidate player (in-app preview)

Curated clips play in a **blocking, focus-trapping modal on desktop** (`PlayerModal` / `ModalShell`).
Evaluating auto-suggested candidates is a triage loop — watch, compare against the article, promote
or dismiss, then watch the next — so **candidate** videos use a different
surface: a **persistent, non-modal pinned player** that keeps playing while the reader keeps reading
and lets a second click swap what's playing. (Full spec: `docs/design/pinned-player.md`.)

On **mobile (`< lg`)** there is no such split: **both** curated and candidate clips play in the **one
unified mobile player** (§"The unified mobile video player"), so the triage loop and the curated
viewing experience share a single surface on the small screen. The desktop split below applies at
`≥ lg`.

- **Desktop candidate dock.** At `≥ lg`, only **YouTube** candidates (with an `embedUrl`)
  open the pinned player; curated clips keep the blocking modal; **non-YouTube** candidates and
  YouTube candidates **with no `embedUrl`** open in a **new tab** (`window.open(watchUrl)`).
- **Standard position + size (desktop `≥ lg`).** A fixed dock in the **bottom-left** corner
  (`bottom/left: 1rem`), width capped at `min(380px, calc(100vw − 2rem))`; vertical 9:16 Shorts are
  height-capped (`min(60vh, 460px)`) and the dock narrows to that frame. Bottom-**left** is deliberate:
  the plus rail and every candidate's **Curate / Not relevant** controls live on the right,
  so docking left keeps them visible and operable while the player is open (no overlap, no layout
  shift). While it is open the page has that much room at its end, so the last lines of the article can be
  scrolled clear of it. On **mobile** the candidate plays in the unified mobile dock instead (below).
- **Persistent + single instance.** `position: fixed`, survives scroll (iframe never re-mounts), one
  player and one iframe at a time; a second candidate click **swaps the iframe `src` in place** rather
  than stacking. The iframe is **created on explicit play and torn down on dismiss** (embed-never-host;
  autoplay only because the user clicked).
- **Dismiss affordance.** A real, keyboard-operable **"✕ Close"** button (glyph **and** word) in the
  title bar; activating it removes the dock and its iframe from the DOM (playback stops).
- **A player goes with its video.** Whatever takes a video off the page (Not relevant, publishing,
  deleting, a moderator's removal), from the player or from the card, also closes the player that is
  showing it. Undo brings back the card, not the player.
- **Metadata + actions (watch + act).** The title bar carries the clip's **caption** plus **creator
  credit** (`handle · platformLabel`), reusing the strip/card footer pattern;
  no match reason inside the dock. Below the frame is the **action row**, so a reader can decide on the
  clip where they watched it: signed in, the candidate's two actions — **Curate** (primary, brand fill)
  and **Not relevant** (secondary) — using the same labels and weight as the on-card controls. Logged
  out, the action row is a single full-width **"Curate this video"** CTA; a logged-out
  dismiss is gated, not shown in the dock.
- **Accessibility model (non-modal).** The dock is a **labeled landmark** (`<section
  aria-label="Video preview">`), **not** a dialog: no `aria-modal`, **no focus trap**, no backdrop. It
  **does not steal focus on open** (no autofocus) and does not block the page. Dismiss is keyboard
  reachable with the project's visible focus ring; closing it returns focus to the control that opened
  it, never to `<body>` (see *Keeping the reader's place*). Any dock-in motion is gated by
  `prefers-reduced-motion`. All chrome is **white-on-`ink`** (AA, no gold) and the
  Close control is signaled by its **word**, never color alone.

## The unified mobile video player

On **mobile (`< lg`)**, **every** video — curated or candidate — plays in **one** non-modal, movable,
viewport-fit player, `MobilePlayerDock`. It is one shared
component: the frame, Close, the park toggle, and the maximize behavior are **identical for every
clip**; only what the two inline reveals show differs by `(kind: curated | candidate) × (signedIn)`.
(Full spec: `docs/design/mobile-player-slim.md`; invariants in
`docs/design/unified-player-mobile.md` + `docs/design/mobile-player-launch.md`.) The viewport is
read **at play time**: a play click on a narrow viewport opens this dock; on a
wide viewport it opens the desktop modal/pinned dock above. An open dock stays in its surface across a
breakpoint crossing — only the next play re-evaluates — so a rehost never interrupts playback.

- **The slim default.** A playing mobile video is the **video frame plus ONE 46px row of four equal
  glyph-above-word cells — Close · Move · Curate · See context — and nothing else** in the default
  chrome. No caption, creator credit, chips, description, or match reason appear in the default; the
  reader keeps reading the article beside the picture. The dock is a frame-first flex column (frame →
  control bar → reveal region) and is **bounded** (capped at `88dvh − insets`, never the full screen;
  a 9:16 Short's frame caps at `min(46vh,380px)`, centered + letterboxed), so a generous slice of the
  article stays visible (≈69% for a 16:9 clip). The frame and bar never shrink or scroll; an open
  reveal's body is the dock's sole scroll area. The page reserves space at the parked edge equal to
  the dock's **measured actual height** so the article can be scrolled fully clear.
- **Two inline reveals (one open at a time).** **Curate** and **See context** are inline expander
  reveals anchored to the bar (`aria-expanded` / `aria-controls`) — never bottom-sheets, so the
  non-modal contract holds. Opening one grows the dock (the frame stays pinned above) and closes the
  other. **See context** is where **all** metadata lives — caption, **creator credit** (`handle ·
  platformLabel`), and the why/note/chips: a candidate shows the **"Why suggested"** match reason; a
  curated clip shows the held marking (if held) + stance/accuracy chips + the full **Context note** on
  a light card + **"Context by @curator."** The creator credit appears **only** here. **Curate** is
  the "act": a candidate signed in shows **✦ Curate** + **✕ Not relevant** (the same vocabulary and
  handlers as the desktop player); a candidate logged out shows a single **✦ Curate this video** CTA
  and no dismiss; a curated clip signed in shows **"Found this useful?"** and the upvote, 44px tall and
  in step with the card's own, and logged out the join nudge. After a Not-relevant the candidate is
  optimistically hidden (rollback on write failure), the dock closes, and focus moves to the General band
  heading.
- **One dock at a time.** Curated and candidate mobile playback share the single-instance guarantee:
  a second play (either kind) **swaps in place** (one `<section>`, one iframe, payload changed); there
  is never a curated dock *and* a candidate dock open at once. A curated⇄candidate swap re-renders the
  same dock with the new `kind`.
- **Movable, keep-reading (the Move toggle).** The **Move** cell is a labeled park toggle whose word
  names the destination ("Move to top" / "Move to bottom", keyboard-operable, never drag — drag fights
  touch scroll and is hard for AT); it parks the full-width dock at the top or bottom edge while the
  article stays scrollable. The page reserves space at the parked edge (an additive, edge-aware spacer
  sized to the dock's measured height, removed on dismiss) so the article never hides permanently
  behind the bar.
- **Maximize is the embed's native button + automatic rotate-to-fill, never a custom control.** There
  is **no custom Maximize control** in the bar. Fullscreen is the embed's **own** native button inside
  the iframe (`allowFullScreen` stays). Rotate-to-maximize is **automatic CSS**: turning the phone
  landscape grows the **same `<section>` and the same iframe** to fill the viewport (`fixed inset-0`) —
  a 16:9 clip fills the landscape width, a 9:16 clip fills the full height upright; rotating back
  restores the slim dock. An on-screen keyboard can make an upright phone's window wider than tall too,
  so a touch screen counts as turned only from 500px wide. A CSS maximize is right because we embed
  third-party iframes and control only the container, not the inner `<video>`; **iPhone Safari has no
  Fullscreen API for an arbitrary element/iframe**, and programmatic native fullscreen requires a user
  gesture an `orientationchange` is not — so a CSS maximize is fully controlled, identical
  cross-platform, and testable.
- **Accessibility model (non-modal).** Like the candidate dock, the unified dock is a **labeled
  landmark** (`<section aria-label="Video player">`), **not** a dialog — no `aria-modal`, **no focus
  trap**, no backdrop, no focus steal on open (including when a reveal opens). The four bar cells, both
  reveals' triggers, and every action inside the reveals are real keyboard-operable `<button>`s (each
  cell ≥46px) with the visible focus ring; Close returns focus to the control that opened the player,
  and the page stays where it is (see *Keeping the reader's place*). **While the player fills the window**
  nothing behind it can be seen, so nothing behind it can be reached: the page and its header are `inert`
  until the player is docked again or closed, and Tab goes from the play button straight to the player.
  All signals are carried by a **word** (the glyph is decorative `aria-hidden`), never color
  or position alone; chrome is white-on-`ink` (AA, no gold), the context note on a light surface
  (`text-ink2`). Motion (dock-in, park, maximize, reveal expand) is gated by `prefers-reduced-motion`.

## Status message

One floating message tells the reader what just happened (`components/topic/StatusMessage.tsx`), on a topic
page and on a curator's own profile. It is fixed to the window, so it is seen wherever the reader has
scrolled. Give every such piece of news to it: a notice in the page's flow is out of view for most of the
readers it is meant for. On the other pages it shows only what belongs to the app (below).

| Type | Glyph | Bar | For |
|---|---|---|---|
| Done | ✓ | sprout | it worked |
| Notice | ⓘ | brand | calm information (the write limit) |
| Problem | ! | red | it didn't work |

- **Look.** A white hardbox card with a colored bar on its left edge. The glyph and a word carry the type;
  the bar's color only supports them.
- **Place.** Bottom right. The pinned player docks bottom left, so the two never meet. On a phone it spans
  the bottom, above a player docked there. Nothing stays hidden under it: while it shows, a page is longer by
  its height, and a feed, which fills the window exactly, is that much shorter (`--message-room`).
- **How long.** A plain "Done" leaves after six seconds, and waits while the pointer or focus is on it.
  Anything with a button, and every problem or notice, stays until it is closed, replaced, or acted on:
  nobody has to race a timer.
- **One at a time.** A new message replaces the old one.
- **A loss is the exception.** A message that says the reader's words are gone (`keep`) stays until the reader
  closes it. A later message covers it, and it is back when that one leaves. It also follows the reader: a save
  goes on after they leave the page, and if it fails they are told on whatever page they are on by then. Losing
  a note is never news they can miss because the next note went well, or because they had moved on.
- **Some messages belong to the app, not to a page** (`tellApp`, `lib/ui/appMessages.ts`): a loss, and a login
  that didn't work (see *When a login doesn't work*). A page without a message of its own gets one for them
  (`components/chrome/AppMessage.tsx`). A page that brings its own once it has loaded takes over what is
  showing, and the focus if it was on ✕.
- **Focus doesn't move to it.** A polite live region announces it, and it sits just before the General
  band in reading order, one step back from where focus lands after a card is removed.
- **Which actions get one.** Publish, add, edit, delete, and remove confirm themselves here, because
  their window has closed. A control that shows its own result (the vote, Watch, Mark complete, the hero)
  speaks here only when it fails.
- **Every save says how it ended**, also when its window was closed while it was running. A failure names the
  video and what was lost: "Couldn't publish “Inside the mitochondria”. Your note wasn't saved." By then the
  reader may be writing about the next one. A title is quoted up to 60 characters. Report failures with
  `useSaveReport` (`components/topic/useSaveReport.ts`), so every page says the same thing the same way.

### Undo for "Not relevant"

"Not relevant" hides a suggestion for **everyone**, at once, so its message offers **Undo**. Undo puts the
suggestion back where it was and removes the saved record. While that is being saved the button does
nothing; if saving fails, the suggestion is hidden again, because the page always matches what is stored.
Only the person who hid it can undo it. If someone else hid it too, it stays hidden and the message says
so. Ctrl+Z (⌘Z) does the same while the button is showing, except in a text field or an open window.
Undo always means the suggestion that was hidden last: hiding another one takes the message away at once.

### Keeping the reader's place

- **Closing a player** changes nothing on the page, so focus goes back to the control that opened it.
- **A player goes with its video**, whatever took it off the page.
- **Removing a card** moves focus to the next card in the same list, or the one before it if it was the
  last, so a curator can work through the strip, the rail, or their profile without starting over. A card
  that an edit moves to another section counts as removed from its list.
- **Removing a card from inside a player** moves focus to the General band heading. The card may be far
  from where the reader is, and the page shouldn't jump to it.
- With no card or control left to go back to, focus goes to the General band heading, or to the heading of
  the profile's list.
- None of these scroll the page, except to bring a neighboring card into view.

Two rules for code that moves the focus:

- **Move it only to rescue it.** By the time a save ends, the reader may be doing something else. The focus
  moves only if the update takes the control that has it off the page. `useFocusRescue`
  (`lib/ui/useFocusRescue.ts`) holds that rule. Call it just before the update.
- **Ask `controlInUse()` which control was pressed** (`lib/ui/controlInUse.ts`), not
  `document.activeElement`. Safari doesn't focus a button that is clicked or tapped.

### Back to the same spot

**A link opens a page at the top**, the whole header included. **Back, Forward, a reload, and a login return
readers to the spot they left.**

| Page | The spot |
|---|---|
| Topic | The section being read and how far into it, and the sections a phone had open. |
| A feed | The video in the window. |
| Every other page | The height. |

- **Every page takes part.** It calls `useReadingPlace` or `useReadingHeight` (`lib/ui/useReadingPlace.ts`),
  or renders `<ReadingPlace />` if the server renders it.
- **Name the spot by what is there** (a section, a video) wherever the page can change height. Videos and
  pictures arrive when they like, and curators add more.
- **The page holds the spot while it settles**, until the reader scrolls, clicks, or presses a key, and for
  five seconds at most once the spot is there. Someone who has moved on is never moved back, also when they
  did so before the page knew where the spot is. A page that comes back shorter than it was, with its videos
  still on their way, is not a reader who scrolled.
- **A spot that is gone** falls back to the height, or to the start of a feed.
- **Links inside the site are `next/link`**, the wordmark too. A plain `<a>` loads the app again, which is slow
  and forgets the topics that are in memory.

## Keyboard focus

**The control that has the keyboard always shows it, on every surface and in both skins, and is always in
view.** Two rules in `app/globals.css` do the work for the whole site, so a component only says which kind of
ring it needs. It never styles a ring of its own: a utility loses to the page-wide rule.

| Where the control sits | Ring | What the component says |
|---|---|---|
| Nearly everywhere | Around it: 3px of `--color-focus-ring`, and 2px of `--color-focus-line` between the two. On the page and on cards the ring shows. On the indigo band or a dark bar the line does. | nothing |
| It fills a bar, a title bar, or a menu, or sits across two surfaces | Inside it, in the color of its own text | `focus-inside` |
| It is a picture or the logo, so any color can be behind the ring | Inside it, a white and an ink line side by side | `focus-on-picture`, on a positioned element |

- **A ring must not be cut off.** It reaches 5px past its control. Give a control inside a box that hides its
  overflow (`truncate`, `overflow-hidden`) that much padding, taken back with a margin, or a ring inside.
- **Two quiet cues are deliberate:** the search field's border turns indigo and thickens, and the account
  button has a thin line in its own text color.
- **In view.** Tab and Shift+Tab bring a control clear of the sticky header, of a docked player, and of a
  status message. `TopicView` says how much of the window a player covers (`--covered-top`,
  `--covered-bottom`), and the message says how tall it is (`--message-height`). Anything new that is fixed to
  the window reports its height the same way. In a window too short for all of them the control comes first:
  asking for more room than there is would push it out at the other edge.
- **A field of several lines comes into view whole.** Tab by itself brings only the line with the cursor, so a
  form on a page scrolls to the field when Tab gets there (`app/contribute/page.tsx`).
- **A heading or region that a script focuses has no ring.** It is a landing spot, not a control.
- **Measure, don't eyeball.** `e2e/keyboard-focus.spec.ts` tabs through a topic page and checks both rules.

## Long words and names

**Text from people and platforms can hold a word of any length, and no such word may widen the page or leave its
box.** A web address in a note, a file name as a video's title, and an article title of eighty letters are all
normal.

- **Plain text needs nothing.** `body` sets `overflow-wrap: break-word`, so a long word breaks at the edge of its
  block.
- **A grid or a flex row has to be told that it may shrink.** Give a grid its columns: `grid-cols-1` can shrink,
  and a bare `grid` takes the width of its longest word. Give the text in a flex row `min-w-0`, and a button
  beside it `shrink-0`.
- **A name in the header stays clear of the logo** (VISUAL_IDENTITY §10.1).
- **No text ends in a line of one word.** Paragraphs and headings outside the article have
  `text-wrap-style: pretty` from `globals.css`, so a new one needs nothing.
- `e2e/long-words.spec.ts` puts a long address in place of every supplied text and checks each page at phone and
  desktop width.

## Windows that hold a note

The Curate, Add video, and Edit windows hold words the curator wrote. Nothing throws them away without
asking (`components/topic/useNoteGuard.tsx`, `lib/ui/useLeaveWarning.ts`).

- **Closing with an unsaved note asks first.** Esc, a click outside, ✕, Cancel, and the browser's Back
  bring up a panel over the form, with the note still in view behind it: **Keep writing** (focused) or
  **Discard**. Closing or reloading the tab brings up the browser's own question, on `/contribute` too. A
  form with nothing to lose closes at once.
- **The cursor is the writer's.** A window sets its focus once, when it opens, and gives it back once,
  when it closes. Neither one scrolls the page. A lookup hands the cursor to the note only if it is still at
  the link.
- **One key press, one window.** When windows are on top of each other, only the top one answers the
  keyboard (`lib/ui/openWindows.ts`).
- **The link that was looked up is the link that is saved.** Editing the link field changes nothing until
  that link is looked up too, and looking up another link keeps what is written. A link without its
  `https://` is made whole first (`fullLink`, `lib/embed/facade.ts`).
- **Enter looks the link up**, and pasting a recognized link looks it up at once.
- **A lookup always ends.** One that couldn't even be sent offers **Try again** and **Add anyway**, like one
  that found nothing.

`/contribute` is a page, not a window, so a link or Back can leave it without a question. It keeps whatever
was typed for the tab instead (`lib/ui/useDraft.ts`), for the account that is logged in, until the clip is added.
When another account logs in while the form is open, what is on the screen stays there and is kept for that
account from then on.
Leaving doesn't stop a clip that is being added: whoever comes back before it is done sees the form as they
left it, and then how it ends. One that has been added is never offered again.

## When a login runs out

A login can end while the page is open, so any write can be refused for it. "Please try again" can't work
then; say what will.

- **A single action** (a vote, Not relevant, Watch, a delete) is rolled back and the login prompt opens,
  with words that fit any action: "Your session ended, so that didn't go through." When a note was lost with
  its window, the prompt names it instead, and keeps those words while it is open: a second loss is added
  to them.
- **A form with a note in it stays open** with everything in it, and shows
  `components/auth/SessionEndedNotice.tsx` above its buttons: the note is still here, and **Log in from a
  new tab ↗**. The tabs share the login, so the form then sends as it is. Logging in from the same tab
  would load a new page over the note.
- **No login prompt opens over such a window**, nor on a page the reader has gone on to since. Whatever was
  refused in the meantime is said in the status message.

The words live in `lib/auth/microcopy.ts` (`AUTH_COPY.expired`). Browser code recognizes the refusal
with `isAuthRequired` (`lib/auth/auth-error.ts`), never by the error's text.

## When a login doesn't work

**It ends on the page it was started from**, at the same spot, and that page says so. The login library's own
error pages are written for whoever runs the server and lead nowhere, so no reader ever sees one.

| What happened | What the reader reads |
|---|---|
| Wikipedia sent them back with a no | ⓘ Login cancelled. You can try again whenever you're ready. |
| Anything else: it took too long, or something is out of order | ! Couldn't sign in just now — please try again. |
| The request for Wikipedia's page got lost, or the browser keeps no cookies | The same, in the prompt whose button was pressed, or else in the status message |
| They are logged in all the same, because they went back and approved twice | nothing |

- **In the status message**, on every page. It stays until the reader closes it, is logged in, tries again, or goes
  to another page, where it would be no news.
- **"Try again" is the login button**, so it is ready for the next try and keeps the focus. Every login button
  uses `useLogIn` (`lib/auth/log-in.ts`), which also says when the request got lost.
- **A logout that fails** leaves the reader where they are, still logged in, and the status message says so:
  "Couldn't sign you out just now — please try again."
- How the reader gets back, and why that can't lead to another site: ARCHITECTURE, *Authentication & identity*.

## When Wikipedia can't be reached

The page asks Wikipedia which article an address means, then loads that article. Either request can fail
on a weak connection, and "it didn't answer" is not "there is no such article".

| What happened | What shows |
|---|---|
| The lookup didn't get through | The title from the address, then the card "Couldn't load the article" with **Try again** and Open on Wikipedia. No plus side: without the lookup, nobody knows which videos belong here. |
| The lookup didn't get through, but wiki+ has the topic stored | The page goes on with the stored title and ID. |
| The article didn't load | The same title and card, and "The curated videos are still here." when there are some. |
| Wikipedia answered that there is no such article | The "Topic not found" page. This is the only case that shows it. |
| The article isn't in Wikidata | The article, and "＋ No videos yet" with the reason: topics are keyed by their Wikidata ID, so there is nothing to attach a video to. No buttons, no Watch, no Mark complete. |

`resolvePage` and `qidToTitle` (`lib/wiki/article.ts`) **throw** when Wikipedia or Wikidata doesn't
answer, and return empty only when it answered that there is nothing. An error inside an HTTP 200 answer is
no answer. Every caller handles both. **Try again** shows the loading skeleton and moves focus to the page's
main content.

## Data implications (already reflected in the clip model)

These map onto the `clip` entity in [`ARCHITECTURE.md`](ARCHITECTURE.md):

- `general` (boolean) + `sectionId` / `sectionLabel` — drives General vs. anchored placement and
  the TOC counts.
- `creator` (handle, name, platform, followers/avatar), `context` note, `stance`, `accuracy`,
  `orientation` (vertical/horizontal), `thumbnail`, `embed_url`, `watch_url` — drive the cards.
- Topic-level counts (videos / creators / curators) feed the wiki+ panel (the right-rail
  counts element; see *Two infoboxes*).

## Open refinements (deferred to implementation)

- Phrase-level anchoring instead of section-level.
- Mobile / single-column behavior (the two-pane sync collapses on narrow screens).
- TikTok embedding (thumbnails are signed URLs that can expire; embeds are unreliable) — likely
  thumbnail + link-out, with YouTube and Instagram Reels using a click-to-load iframe facade
  (Reels play through Instagram's official embed page — `docs/design/instagram-reels.md`).
- How much of the larger set (`stats.totalClips`) to surface and the "see all" / browse flow.
