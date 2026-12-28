"use client";

import { LoadFailure } from "@/components/chrome/LoadFailure";
import type { TopicStats } from "@/lib/data/types";
import { whileSaving } from "@/lib/ui/whileSaving";
import { Stat } from "./Stat";

// The wiki+ panel (docs/TOPIC_PAGE_DESIGN.md, "Two infoboxes"): a thin indigo cap, then a section for each
// thing it has to show. Counts come first, then Watch, then the curator's mark-complete control.
//
// The derived states share ONE structure (§6), reshaping only the counts/volume block:
//   - none           (0 curated, 0 suggestions, → no counts block. The General strip says the topic has
//                     nothing on its way)          no videos; a "0" here would only say it again.
//   - empty          (0 curated, ≥1 suggestion) → dashed bg2 panel: the suggestion numeral
//                                                  + "uncurated videos".
//   - mixed          (≥1 curated, ≥1 sugg.)     → the 3-up Videos/Creators/Curators grid
//                                                  + the "{V} curated · {M} suggested"
//                                                  two-count line.
//   - fully-curated  (≥1 curated, 0 sugg.)      → the 3-up grid only (no suggestion count,
//                                                  no unvetted line).
// Plus the §6.5 ERROR floor: header + an honest line + "Try again", no counts. This card is the page's one
// place for that message: it is near the top at every width.
//
// The unvetted meaning is carried in TEXT ("suggested" / "uncurated"), never by
// color or border alone (§9). Gold is not used.
//
// ── "Marked complete" / closed to suggestions (design overview-card-cleanup.md, revising #159). ──
// On a complete topic the card grows ONE surface: the CURATOR CONTROL at the FOOT, SIGNED-IN ONLY —
// the "Mark topic complete" ⇄ "Reopen to suggestions" toggle. The affordance gate is `signedIn`; the
// SECURITY control is the role-gated Server Action (the host re-checks the curator server-side). The
// host (`TopicView`) owns `closedToSuggestions`/`marking` + the optimistic-with-rollback wiring; this
// component is presentational.
//
// The reader-facing completion SIGNAL and the per-viewer "show suggestions anyway" REVEAL do NOT live
// in this card — they are the trailing toggle item in the General strip's scroll row
// (`GeneralStrip`), where the videos they govern live. So the card carries no status notice, no
// override, and no add-a-video path (the strip's add is signed-in-only). At a complete + zero-curated
// topic the card has no counts to show; for a logged-out reader it then has no body at all and renders
// nothing (the strip's minimal band + the article carry that state — see the empty-body guard below).

export function Infobox({
  hasCurated,
  stats,
  suggestionCount,
  storeError = false,
  retrying = false,
  onRetry = () => {},
  candidatesLoading = false,
  signedIn = false,
  closedToSuggestions = false,
  marking = false,
  onToggleComplete,
  watching = false,
  watchInFlight = false,
  onToggleWatch,
}: {
  /** ≥1 curated clip — selects the numeral grid vs. the empty volume panel. */
  hasCurated: boolean;
  stats: TopicStats;
  /** Remaining, deduped suggestions (`liveCandidates.length`) — `{M}` in mixed / the empty numeral. */
  suggestionCount: number;
  /** Store-read failure floor (§6.5): render the cap + an honest line + "Try again", no counts. */
  storeError?: boolean;
  /** The read is being tried again. */
  retrying?: boolean;
  /** Read the topic's videos again. */
  onRetry?: () => void;
  /** Suggestions may still arrive (topic-loading-states §4 row 4). While they may — on an uncurated
   *  topic with none found yet — the volume block shows a projector-scan loading treatment, so the card
   *  never asserts a count it doesn't have. */
  candidatesLoading?: boolean;
  /**
   * Is the viewer signed in — the AFFORDANCE gate for the curator mark/un-mark control (the foot
   * row). Logged-out never sees a mutating control; the SECURITY control is the role-gated Server
   * Action. Default false so an anonymous render shows no control and the read-path render is
   * unchanged for a not-complete topic.
   */
  signedIn?: boolean;
  /** Is the topic marked complete (`closed_to_suggestions`). Drives the curator control's label
   *  (Mark complete ⇄ Reopen) and, with zero curated videos, the dialed-down card (no counts). */
  closedToSuggestions?: boolean;
  /** A mark/un-mark write is in flight → the foot button shows a busy word (Marking…/Reopening…), which
   *  is then its name, and ignores a press. It keeps the focus (`whileSaving`). */
  marking?: boolean;
  /** Activate the curator mark/un-mark toggle (host's optimistic-with-rollback). */
  onToggleComplete?: () => void;
  // ── Watchlist (issue #162 — a per-user "follow this topic" toggle) ──────────────────────────────
  /** Does THIS viewer watch this topic — the per-viewer state, hydrated off the read path (the
   *  `votedClipIds` posture). Drives the watch button's label/treatment (＋ Watch topic ⇄ ✓ Watching).
   *  Always `false` for a logged-out (or not-yet-hydrated) render — the button then invites login. */
  watching?: boolean;
  /** A watch/un-watch write is in flight → the button shows a busy word (Adding…/Removing…), which is
   *  then its name, and ignores a press. It keeps the focus (`whileSaving`). */
  watchInFlight?: boolean;
  /** Activate the watch toggle (host's login-gate-on-click + optimistic-with-rollback). Rendered for
   *  EVERY viewer when provided (discoverable; the flywheel) — a logged-out tap opens the login gate.
   *  Absent ⇒ no watch control (e.g. before the topic resolves). */
  onToggleWatch?: () => void;
}) {
  const isEmpty = !hasCurated;
  const isMixed = hasCurated && suggestionCount > 0;
  // An uncurated topic whose candidate search has not settled: the suggestion numeral is not yet
  // trustworthy, so show the volume block as loading rather than asserting a count (AC1).
  const isEmptyLoading = isEmpty && candidatesLoading && suggestionCount === 0;

  // The counts block shows what there is. It is left out when there is nothing to count:
  //   - on a COMPLETE topic with zero curated videos (overview-card-cleanup §3.4), where a "0 videos"
  //     grid or a dashed suggestion-volume block would read as broken / would point at suppressed
  //     suggestions; and
  //   - on a topic with no videos and no suggestions, which the General strip already says in words.
  // Curated counts always show (curated content is never suppressed).
  const showCounts =
    hasCurated ||
    (!closedToSuggestions && (isEmptyLoading || suggestionCount > 0));

  // Empty-body guard (overview-card-cleanup §3.5): the card renders only when it has body content —
  // the store-error line, a counts block, the watch control, or the signed-in curator mark/reopen
  // control. Otherwise the body would be just the cap, so render nothing.
  // The watch control (issue #162) renders for EVERY viewer when provided, but NOT under a store
  // error (a write surface is meaningless when reads are failing — the mark-complete reasoning). It
  // adds body, so a complete + zero-video topic that would otherwise be empty still shows the panel
  // with the watch affordance (the desirable change: the personal follow is always reachable).
  const showWatch = !!onToggleWatch && !storeError;
  const hasBody =
    storeError ||
    showCounts ||
    (signedIn && !!onToggleComplete) ||
    showWatch;
  if (!hasBody) return null;

  return (
    <div className="plus-card overflow-hidden" data-testid="plus-overview">
      {/* Header — a thin solid brand cap, no text (overview-card-cleanup §3.1). It marks the card as a
          plus-side element by color + the hardbox language; the brand WORDMARK's home is the universal
          projector header (VI §10.1), so the card needs no "＋plus" text. Decorative → aria-hidden. */}
      <div className="h-2.5 border-b-2 border-hardbox bg-brand" aria-hidden />

      {storeError ? (
        // §6.5 read-failure floor: an honest line and the way to try again, in place of the counts
        // block. No numerals. The watch and curator mark/reopen controls are absent too (the flags live
        // on data that didn't load, and a write surface is meaningless when reads fail).
        <div className="p-4">
          <LoadFailure
            message="Couldn't load curated videos. The article is unaffected."
            retrying={retrying ? "Loading curated videos…" : null}
            onRetry={onRetry}
          />
        </div>
      ) : (
        // One rule between sections, and the same space above and below each one's content.
        <div className="divide-y-2 divide-hardbox">
          {/* Counts / volume block — the single state-variant region (see `showCounts`). */}
          {showCounts && (
            <div className="p-4">
              {isEmptyLoading ? (
                // Empty + candidates still loading (topic-loading-states §4 row 4): hold the volume
                // block in the projector-scan loading treatment rather than asserting "0 uncurated
                // videos". Two static neutral bars stand in for the numeral + label; the scan sweeps
                // across them. Announced via the candidate polite live region (TopicView), so the
                // skeleton itself needs no text (§5.2/§5.3).
                <div
                  aria-busy="true"
                  className="relative flex items-center gap-3 border-2 border-dashed border-[var(--color-emptyrule)] bg-surface-2 px-3 py-2.5"
                >
                  <div className="skeleton-bar h-8 w-8" />
                  <div className="skeleton-bar h-3.5 w-24" />
                  <span className="projector-scan projector-scan-plus" aria-hidden="true" />
                </div>
              ) : isEmpty ? (
                // Empty: a dashed, light (bg2) panel — visually "provisional", matching the
                // unvetted candidate language. The word "uncurated" carries the unvetted
                // meaning in TEXT (§6.1 / §9), not the dashed border/fill alone.
                <div className="flex items-center gap-3 border-2 border-dashed border-[var(--color-emptyrule)] bg-surface-2 px-3 py-2.5">
                  <p className="bignum text-3xl leading-none text-brand">
                    {suggestionCount}
                  </p>
                  <div className="leading-tight">
                    <p className="plus-sans text-[12px] font-bold text-ink-plus">
                      {suggestionCount === 1 ? "uncurated video" : "uncurated videos"}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Mixed + fully-curated: the three-numeral grid (§6.2 / §6.3). */}
                  <div className="grid grid-cols-3 divide-x-2 divide-hardbox border-2 border-hardbox">
                    <Stat n={stats.videos} label="Videos" />
                    <Stat n={stats.creators} label="Creators" />
                    <Stat n={stats.curators} label="Curators" />
                  </div>
                  {/* Mixed only: the rescoped once-per-context two-count line. "suggested"
                      carries the unvetted meaning in TEXT (§6.2 / §9). Absent in
                      fully-curated (no suggestion count, no unvetted line — §6.3). Also absent on
                      a COMPLETE mixed topic: the suggestion volume is suppressed (issue #159 / AC10),
                      so `suggestionCount` is fed as 0 → `isMixed` false → no line. */}
                  {isMixed && (
                    <p className="plus-body mt-2 text-center text-[12px] text-ink2">
                      {stats.videos} curated ·{" "}
                      <span className="font-bold">{suggestionCount} suggested</span>
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* The WATCHLIST control (issue #162) — the card FOOT row, shown to EVERY viewer (the
              personal follow is discoverable; a logged-out tap opens the login gate — design §2.2/
              §2.4). It sits ABOVE the curator mark-complete control (watch is the broader, any-user
              action). The WORD states the action + state (no `aria-pressed` — a labeled action button
              is the clearer model, matching mark-complete); the ＋/✓ glyphs are decorative reinforcement
              (never color/glyph alone — §4). Optimistic-with-rollback lives in the host; here it shows
              the busy word while `watchInFlight`. The helper line sits under the
              not-watching button; once watching the state is self-evident so the line is omitted. */}
          {showWatch && (
            <div className="p-4">
              <button
                type="button"
                onClick={onToggleWatch}
                aria-label={
                  watchInFlight
                    ? undefined
                    : watching
                      ? "Watching this topic — tap to remove from your watchlist"
                      : "Watch topic — follow it in your watchlist"
                }
                className={`block w-full border-2 border-hardbox px-3 py-2 text-center plus-sans text-[13px] font-bold transition aria-disabled:cursor-default aria-disabled:opacity-60 ${
                  watching
                    ? "bg-brand text-white hover:bg-brand/90"
                    : "bg-surface-raised text-ink-plus hover:bg-surface-2"
                }`}
                {...whileSaving(watchInFlight)}
              >
                {watchInFlight ? (
                  watching ? (
                    "Adding…"
                  ) : (
                    "Removing…"
                  )
                ) : watching ? (
                  <>
                    <span aria-hidden>✓</span> Watching
                  </>
                ) : (
                  <>
                    <span aria-hidden>＋</span> Watch topic
                  </>
                )}
              </button>
              {!watching && (
                <p className="plus-body mt-1.5 text-[12px] leading-snug text-ink2">
                  Follow this topic to see its new curations in your watchlist.
                </p>
              )}
            </div>
          )}

          {/* The CURATOR mark/un-mark control — the card FOOT row, SIGNED-IN ONLY (the affordance
              gate; the role-gated Server Action is the security control). A quiet, deliberate
              plus-side action: a secondary raised/white toggle. The WORD states what tapping does (no
              `aria-pressed`/`role=switch` — a labeled action button is the clearer model).
              Optimistic-with-rollback lives in the host; here it shows the busy word while
              `marking`. The helper line sits under the not-complete button; when already complete the
              line is omitted (the strip's trailing toggle carries the reader-facing explanation). */}
          {signedIn && onToggleComplete && (
            <div className="p-4">
              <button
                type="button"
                onClick={onToggleComplete}
                aria-label={
                  marking
                    ? undefined
                    : closedToSuggestions
                      ? "Reopen to suggestions — un-mark this topic complete"
                      : "Mark topic complete — close it to suggestions"
                }
                className="block w-full border-2 border-hardbox bg-surface-raised px-3 py-2 text-center plus-sans text-[13px] font-bold text-ink-plus transition hover:bg-surface-2 aria-disabled:cursor-default aria-disabled:opacity-60"
                {...whileSaving(marking)}
              >
                {marking ? (
                  // The flag already has its new value, so it says what is being saved.
                  closedToSuggestions ? (
                    "Marking…"
                  ) : (
                    "Reopening…"
                  )
                ) : closedToSuggestions ? (
                  "Reopen to suggestions"
                ) : (
                  <>
                    <span aria-hidden>✓</span> Mark topic complete
                  </>
                )}
              </button>
              {!closedToSuggestions && (
                <p className="plus-body mt-1.5 text-[12px] leading-snug text-ink2">
                  Stops showing unvetted suggestions to readers. Any curator can reopen it.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
