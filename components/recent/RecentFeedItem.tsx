"use client";

import Link from "next/link";
import type { ContributorClip } from "@/lib/data/types";
import { CreatorCredit } from "@/components/topic/CreatorCredit";
import {
  CurationChips,
  CurationContextBy,
  CuratorNote,
} from "@/components/topic/CurationBlock";
import { HeldMarking } from "@/components/topic/HeldMarking";
import { UpvoteControl } from "@/components/topic/UpvoteControl";
import { ClipStage } from "@/components/recent/ClipStage";
import { topicHref } from "@/lib/wiki/topicRoute";

// One item of a curation feed (`/recent`, issue #160 / design §2; `/watchlist`, #162). A window-sized
// "stage" carrying ONE curated `ContributorClip` out of its topic, with its full wiki+ trust layer.
// Two regions, stacked on a phone / side by side on a wide or short window (`.feed-item`, globals.css):
//
//   • The video stage (the hero, §2.3 / §3.2): a black-backed, orientation-letterboxed frame holding
//     a click-to-play poster FACADE (ClipStage) — nothing loads until the reader plays it. On play
//     (owned by the parent — single active player + auto-pause, §3.3) the embed takes the poster's
//     place in the SAME box. The frame is sized to the stage in both directions, so the video is
//     never cropped, whatever the window's shape.
//   • The curation panel (§2.1 / §2.2): the clip caption, then the curation card with the note first,
//     then the read-only upvote count (§6.2). That part is the item's sole internal scroll region
//     (§3.1), and its spacing leaves the note's first line in view in every window. Beneath it, always
//     in view, the pinned row: the way to the topic (§2.4) and the way to the next curation
//     (docs/design/ux-joy-pass.md §3.4).

const STEP_BUTTON =
  "inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 border-2 border-hardbox bg-surface-raised px-3 text-sm font-bold text-ink-plus hover:shadow-[2px_2px_0_var(--color-hardbox-offset)]";

export function RecentFeedItem({
  clip,
  index,
  total,
  isPlaying,
  onPlay,
  onNext,
  onPrevious,
  registerStage,
}: {
  clip: ContributorClip;
  /** 1-based position, for the item's accessible label ("…, curation N of M"). */
  index: number;
  /** Total loaded count, for the accessible label (it grows as pages load — honest "of N so far"). */
  total: number;
  /** Is THIS item the one currently playing (parent owns single-active + auto-pause — §3.3). */
  isPlaying: boolean;
  /** Ask the parent to make this item the active player (mounts the iframe; stops any prior). */
  onPlay: () => void;
  /** Move to the item after this one — or, from the last loaded item, to the feed's tail. */
  onNext: () => void;
  /** Move to the item before this one. Absent on the first item. */
  onPrevious?: () => void;
  /** Register the stage element so the parent's IntersectionObserver can auto-pause on scroll-away. */
  registerStage: (el: HTMLElement | null) => void;
}) {
  return (
    <article
      aria-label={`${clip.caption} — curation ${index} of ${total}`}
      className="feed-item"
    >
      {/* ── The video stage (the hero). Black backing, the orientation-letterboxed frame centred. ── */}
      <div ref={registerStage} className="feed-stage">
        <ClipStage
          clip={clip}
          isPlaying={isPlaying}
          onPlay={onPlay}
          className={
            clip.orientation === "vertical"
              ? "feed-frame-vertical"
              : "feed-frame-landscape"
          }
        />
      </div>

      <div className="feed-panel bg-[var(--color-content-white)]">
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {/* The caption — the clip's own title, bold, ≤2 lines (§2.2 item 2). Distinct from the
              card's creator credit. */}
          <p className="line-clamp-2 text-[15px] font-bold leading-snug text-ink-plus">
            {clip.caption}
          </p>

          {/* The curation card (§2.1): the parts the topic page uses, in the feed's own order. The note
              comes first, because it says what a video nobody asked for is worth, and a phone has room
              for little else. The creator stands below the line: above it is what the curator says,
              below it whose video this is. No join nudge (§6.4): the feed's join path is the topic
              link + header auth. */}
          <div className="mt-2 border-2 border-hardbox bg-surface-raised p-3 text-left [&>:first-child]:mt-0">
            {clip.held && <HeldMarking />}
            <CuratorNote clip={clip} />
            <CurationContextBy clip={clip} />
            <CurationChips clip={clip} />
            <div className="mt-3 border-t border-hardbox/15 pt-3">
              <CreatorCredit video={clip} />
            </div>
          </div>

          {/* Read-only social proof (§6.2): the static, non-interactive, unfocusable "N upvotes"
              label — the SAME read-only rendering UpvoteControl gives logged-out (signedIn=false
              forces the static label even when the reader is signed in; the feed never shows the
              interactive toggle — §6.3). A count of 0 renders nothing. `onActivate` is unused. */}
          <div className="mt-3">
            <UpvoteControl
              count={clip.upvotes ?? 0}
              voted={false}
              signedIn={false}
              surface="light"
              onActivate={() => {}}
            />
          </div>
        </div>

        {/* The pinned row — outside the scroll region, so the way onward is in view however long the
            note is. */}
        <div className="flex shrink-0 items-center gap-2 border-t-2 border-hardbox bg-surface px-5 py-2">
          {/* The topic (§2.4) — a real <Link> to the canonical title route. The word carries the
              meaning (never color alone); the → glyph is decorative. */}
          <Link
            href={topicHref(clip.topicTitle)}
            className="mr-auto flex min-h-[44px] min-w-0 items-center text-[13px] font-bold leading-tight text-link hover:underline"
          >
            <span className="line-clamp-2">
              Curated on {clip.topicTitle} <span aria-hidden>→</span>
            </span>
          </Link>
          {onPrevious && (
            <button
              type="button"
              onClick={onPrevious}
              aria-label="Previous curation"
              className={STEP_BUTTON}
            >
              <span aria-hidden>↑</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNext}
            aria-label="Next curation"
            className={STEP_BUTTON}
          >
            Next <span aria-hidden>↓</span>
          </button>
        </div>
      </div>
    </article>
  );
}
