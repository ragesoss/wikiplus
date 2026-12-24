// Derived loading/empty/error state for the Topic page (topic-loading-states §4;
// docs/TOPIC_PAGE_DESIGN.md, "Empty state").
//
// The Topic page has two INDEPENDENT regions (the article column + the plus side) on independent
// async flows; the page is the product of an article state × a plus state. The rule this module holds
// is honesty of copy: the page says a topic has no videos ONLY when that is known. Never while a read
// or a search is still running, never when a read failed, and never when the videos are simply somewhere
// else on the page. It is a PURE derivation, so each rule is unit-testable in isolation (the render in
// TopicView reads from it).

/** What decides whether the search for suggestions can still change the count. */
export interface SuggestionSearchInput {
  /** A source is switched on. Without one, no search ever runs. */
  enabled: boolean;
  /** The article fetch. The search needs the article's sections, so it starts once this is "ready". */
  article: "loading" | "ready" | "error";
  /** The search for this article has come back. */
  searched: boolean;
}

/**
 * Whether suggestions may still arrive. The videos already on the topic usually load before the article
 * does, so there is a stretch where nothing has been found because nothing has been searched yet. That
 * stretch counts as pending: a zero in it is not an answer. An article that failed to load means no
 * search will run, so nothing is pending.
 */
export function isSuggestionSearchPending(s: SuggestionSearchInput): boolean {
  return s.enabled && s.article !== "error" && !s.searched;
}

/** The plus-side facts the empty state consumes. Note the absence of the article state: this is a
 *  PLUS-SIDE condition, and an article error neither triggers nor suppresses it (§4, AC2). */
export interface PlusSideInput {
  /** The read of the topic's videos has settled. */
  storeReady: boolean;
  /** The read of the topic's videos failed. The overview card says so instead. */
  storeError: boolean;
  /** Suggestions may still arrive (`isSuggestionSearchPending`). */
  candidatesLoading: boolean;
  /** ≥1 curated clip, in the band or on a section. */
  hasCurated: boolean;
  /** Section-anchored remaining suggestions. */
  sectionCandidatesCount: number;
  /** General-band remaining suggestions. */
  generalCandidatesCount: number;
}

/**
 * The SINGLE gate for "No videos yet" (topic-loading-states §4, AC1/AC2). True ONLY when ALL of these
 * hold:
 *   - the read has settled and did NOT fail;
 *   - the search for suggestions has settled;
 *   - there are 0 curated clips anywhere on the topic; and
 *   - both suggestion pools are genuinely zero.
 */
export function hasNoVideos(s: PlusSideInput): boolean {
  return (
    s.storeReady &&
    !s.storeError &&
    !s.candidatesLoading &&
    !s.hasCurated &&
    s.sectionCandidatesCount === 0 &&
    s.generalCandidatesCount === 0
  );
}

/** The facts that decide whether the General band is on the page. */
export interface GeneralBandInput extends PlusSideInput {
  /** General-band curated clips. */
  generalClipsCount: number;
  /** The topic is marked complete and this viewer hasn't asked for its suggestions. */
  suppressed: boolean;
  /** The viewer can add a video. */
  signedIn: boolean;
}

/**
 * Whether the General band is on the page. It earns its place by having something to show, by still
 * looking, or by being the one spot that says the topic has no videos. When every video belongs to a
 * section, the band has nothing of its own: a reader sees no band, and a signed-in curator keeps it as
 * the place to add one. A failed read shows no band, because the overview card carries that message. A
 * completed topic with no general video shows none either: it has nothing left to suggest.
 */
export function showsGeneralBand(s: GeneralBandInput): boolean {
  if (!s.storeReady || s.storeError) return false;
  if (s.generalClipsCount > 0) return true;
  if (s.suppressed) return false;
  return (
    s.generalCandidatesCount > 0 ||
    s.candidatesLoading ||
    s.signedIn ||
    hasNoVideos(s)
  );
}

/** The plus-side facts the candidate-loading line gate consumes. */
export interface CandidatesLoadingLineInput {
  /** The store read failed (`storeError`) — the overview card says so instead. */
  storeError: boolean;
  /** Suggestions may still arrive (`isSuggestionSearchPending`). */
  candidatesLoading: boolean;
  /** Section-anchored remaining suggestions already resolved. */
  sectionCandidatesCount: number;
}

/**
 * The candidate-loading line (`Looking for suggestions…`) gate (topic-loading-states §4 row 7).
 * It renders ONLY while suggestions may still arrive AND no rail suggestions have resolved AND the
 * store did NOT error, so it never coexists with the "Couldn't load curated videos" message. (The
 * candidate effect also bails on `storeError`; this gate is the belt-and-suspenders consistency.)
 */
export function shouldShowCandidatesLoadingLine(
  s: CandidatesLoadingLineInput,
): boolean {
  return !s.storeError && s.candidatesLoading && s.sectionCandidatesCount === 0;
}
