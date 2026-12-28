import { describe, expect, it } from "vitest";
import {
  hasNoVideos,
  isSuggestionSearchPending,
  shouldShowCandidatesLoadingLine,
  showsGeneralBand,
  type CandidatesLoadingLineInput,
  type GeneralBandInput,
  type PlusSideInput,
} from "@/app/topic/loading-state";

// The single load-bearing gate for the misleading-empty bug (#146, topic-loading-states §4).
// "No videos yet" is said ONLY when the plus side has GENUINELY settled empty — never during load,
// never as a consequence of an article error (AC1, AC2).

/** A genuinely-settled-empty plus side: the ONE input that returns true. */
const settledEmpty: PlusSideInput = {
  storeReady: true,
  storeError: false,
  candidatesLoading: false,
  hasCurated: false,
  sectionCandidatesCount: 0,
  generalCandidatesCount: 0,
};

describe("hasNoVideos (the §4 gate)", () => {
  it("is true only when the plus side has genuinely settled empty (b)", () => {
    expect(hasNoVideos(settledEmpty)).toBe(true);
  });

  it("AC1: is false while the store is still loading", () => {
    expect(
      hasNoVideos({ ...settledEmpty, storeReady: false })
    ).toBe(false);
  });

  it("AC1: is false while suggestions may still arrive", () => {
    expect(
      hasNoVideos({ ...settledEmpty, candidatesLoading: true })
    ).toBe(false);
  });

  it("AC2: is false when the store read errored (the overview card says so instead)", () => {
    expect(
      hasNoVideos({ ...settledEmpty, storeError: true })
    ).toBe(false);
  });

  it("is false when there are curated clips (reads as fully-curated, not empty)", () => {
    expect(
      hasNoVideos({ ...settledEmpty, hasCurated: true })
    ).toBe(false);
  });

  it("is false when section candidates remain", () => {
    expect(
      hasNoVideos({ ...settledEmpty, sectionCandidatesCount: 2 })
    ).toBe(false);
  });

  it("is false when general candidates remain", () => {
    expect(
      hasNoVideos({ ...settledEmpty, generalCandidatesCount: 3 })
    ).toBe(false);
  });

  it("AC2: is blind to fetchState — the gate has no article input, so an article error cannot trigger or suppress it; a genuinely-settled-empty plus side returns true regardless of the (absent) article state", () => {
    // The input shape carries NO fetchState: the gate cannot depend on the article succeeding,
    // and an article error cannot, on its own, surface this copy. The same settled-empty input
    // is the plus side's own honest state whether the article is ready, loading, or errored.
    expect(hasNoVideos(settledEmpty)).toBe(true);
    expect("fetchState" in settledEmpty).toBe(false);
  });
});

// The candidate-loading line (`Looking for suggestions…`) gate (#148, topic-loading-states §4 row 7).
// `storeReady` flips true even on a store-read error, so this line must be gated on `!storeError`
// too — otherwise the rail could show both its error floor and the loading line at once.

/** A live candidate search in flight, no rail suggestions resolved, store healthy: returns true. */
const searchingNoStoreError: CandidatesLoadingLineInput = {
  storeError: false,
  candidatesLoading: true,
  sectionCandidatesCount: 0,
};

describe("shouldShowCandidatesLoadingLine (§4 row 7)", () => {
  it("shows while a candidate search is in flight with no rail suggestions resolved", () => {
    expect(shouldShowCandidatesLoadingLine(searchingNoStoreError)).toBe(true);
  });

  it("never shows when the store read errored (the rail shows its own floor, not both)", () => {
    expect(
      shouldShowCandidatesLoadingLine({
        ...searchingNoStoreError,
        storeError: true,
      })
    ).toBe(false);
  });

  it("does not show when no candidate search is in flight", () => {
    expect(
      shouldShowCandidatesLoadingLine({
        ...searchingNoStoreError,
        candidatesLoading: false,
      })
    ).toBe(false);
  });

  it("does not show once rail suggestions have resolved", () => {
    expect(
      shouldShowCandidatesLoadingLine({
        ...searchingNoStoreError,
        sectionCandidatesCount: 2,
      })
    ).toBe(false);
  });
});

// A search needs the article's sections, so it starts after the article arrives. The topic's own videos
// are usually in before that, and a zero counted then isn't an answer.
describe("isSuggestionSearchPending", () => {
  it("is pending from before the search starts until it comes back", () => {
    const search = { enabled: true, searched: false } as const;
    expect(isSuggestionSearchPending({ ...search, article: "loading" })).toBe(true);
    expect(isSuggestionSearchPending({ ...search, article: "ready" })).toBe(true);
    expect(
      isSuggestionSearchPending({ enabled: true, article: "ready", searched: true })
    ).toBe(false);
  });

  it("is never pending when no search will run: no source, or no article", () => {
    expect(
      isSuggestionSearchPending({ enabled: false, article: "ready", searched: false })
    ).toBe(false);
    expect(
      isSuggestionSearchPending({ enabled: true, article: "error", searched: false })
    ).toBe(false);
  });
});

describe("showsGeneralBand", () => {
  /** A topic with nothing on it, read by someone signed out. */
  const reader: GeneralBandInput = {
    ...settledEmpty,
    generalClipsCount: 0,
    suppressed: false,
    signedIn: false,
  };
  /** Every video belongs to a section. */
  const sectionsOnly = { ...reader, hasCurated: true };

  it("shows for a general video, a general suggestion, a search still running, and an empty topic", () => {
    expect(
      showsGeneralBand({ ...reader, hasCurated: true, generalClipsCount: 1 })
    ).toBe(true);
    expect(showsGeneralBand({ ...reader, generalCandidatesCount: 1 })).toBe(true);
    expect(showsGeneralBand({ ...sectionsOnly, candidatesLoading: true })).toBe(true);
    expect(showsGeneralBand(reader)).toBe(true);
  });

  it("with only section videos, shows for a curator (to add one) and not for a reader", () => {
    expect(showsGeneralBand(sectionsOnly)).toBe(false);
    expect(showsGeneralBand({ ...sectionsOnly, signedIn: true })).toBe(true);
  });

  it("doesn't show before the read settles, or when it failed", () => {
    expect(showsGeneralBand({ ...reader, storeReady: false })).toBe(false);
    expect(showsGeneralBand({ ...reader, storeError: true, signedIn: true })).toBe(
      false
    );
  });

  it("on a completed topic, shows only for a general video", () => {
    const complete = { ...reader, suppressed: true, signedIn: true };
    expect(showsGeneralBand(complete)).toBe(false);
    expect(
      showsGeneralBand({ ...complete, hasCurated: true, generalClipsCount: 1 })
    ).toBe(true);
  });
});
