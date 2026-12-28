import type { ArticleSection, Candidate } from "@/lib/data/types";

// The pluggable candidate-source layer (spec AC13; ARCHITECTURE §"Candidate
// suggestion" — "multi-platform by design; YouTube-only in the MVP"). A source
// runs ONE search for a topic and returns provider-neutral results; the shared
// pipeline (lib/candidates/pipeline.ts) does section-matching, dedup, placement,
// caching and the no-key/error fallback around it. Adding TikTok/Vimeo later is a
// new `CandidateSource` registered in lib/candidates/index.ts — not a rewrite.

/**
 * One normalized search hit from a provider, before placement/matchReason. The
 * pipeline turns these into `Candidate`s (it owns `general`, `sectionSlug`,
 * `matchReason`, the placement, and dedup). A source only knows how to *fetch and
 * normalize* its platform's results.
 */
export interface RawCandidate {
  /** Stable provider video id (the dedup key, with `platform`). */
  videoId: string;
  platform: Candidate["platform"];
  platformLabel: string;
  /** Human-facing label of the source, e.g. "YouTube" (→ Candidate.source). */
  source: string;
  watchUrl: string;
  embedUrl?: string;
  thumbnailUrl?: string;
  thumbGrad?: string;
  /** Video title shown as the candidate caption. */
  caption: string;
  /** Free text the section matcher reads (title + description + tags joined). */
  searchText: string;
  orientation: Candidate["orientation"];
  creator: Candidate["creator"];
}

/** The context a source needs to run its single search for a topic. */
export interface SourceContext {
  topicQid: string;
  topicTitle: string;
}

/**
 * The provider doesn't take more searches for now, and there is no kept answer. Trying again doesn't help until it
 * does.
 */
export class SearchesUsedUpError extends Error {
  constructor() {
    super("The searches are used up for now.");
    this.name = "SearchesUsedUpError";
  }
}

/**
 * A registered candidate source. `isEnabled()` gates the live path (e.g. YouTube
 * is disabled when its key is unset — AC1/AC14); `search()` makes the single
 * request and returns normalized hits in the provider's own relevance order.
 * It resolves to `[]` only when the provider answered that there is nothing, and THROWS when
 * there is no answer: `SearchesUsedUpError`, or any other error for a failure that may pass (network).
 * The pipeline must tell an answer from a failure: an answer is kept for a day, and a failure is not.
 */
export interface CandidateSource {
  /** e.g. "youtube" — for logging/registry only. */
  id: string;
  isEnabled(): boolean;
  search(ctx: SourceContext): Promise<RawCandidate[]>;
}

/** Extra context for the live pipeline: the article sections to match against. */
export interface SuggestContext {
  topicTitle: string;
  sections: ArticleSection[];
  /** Curated clips for the topic — deduped against (AC8). */
  curatedVideoKeys: Set<string>;
}
