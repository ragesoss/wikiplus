"use client";

import Link from "next/link";
import { useState } from "react";
import { ClipStage } from "@/components/recent/ClipStage";
import { CreatorCredit } from "@/components/topic/CreatorCredit";
import {
  CurationChips,
  CurationContextBy,
  CuratorNote,
} from "@/components/topic/CurationBlock";
import type { ContributorClip } from "@/lib/data/types";
import { topicHref } from "@/lib/wiki/topicRoute";

// FeaturedCuration — the newest curated video, on the home page beside the intro (docs/design/
// ux-joy-pass.md §6). It shows a first-time visitor what wiki+ IS: a video that plays right there, the
// signals and note a person added to it, and the topic it belongs to.
//
// It is composed from the parts the players and feeds already use (stage, credit, chips, note,
// "context by"), so every trust signal here looks and reads as it does everywhere else. The note is a
// preview: three lines, with the whole of it one press away on the topic.
//
// The card is stacked (video over details) except at tablet widths, where the two sit side by side so
// a wide column doesn't turn the video into a full screen.

const CARD = "plus-card md:grid md:grid-cols-2 lg:block";
const FRAME =
  "flex items-center justify-center border-b-2 border-hardbox bg-black md:border-b-0 md:border-r-2 lg:border-b-2 lg:border-r-0";

export function FeaturedCuration({ clip }: { clip: ContributorClip }) {
  const [playing, setPlaying] = useState(false);
  return (
    <section aria-labelledby="latest-curation-heading" className={CARD}>
      <div className={FRAME}>
        <ClipStage
          clip={clip}
          isPlaying={playing}
          onPlay={() => setPlaying(true)}
          className={
            clip.orientation === "vertical"
              ? "aspect-[9/16] h-[360px]"
              : "aspect-video w-full"
          }
        />
      </div>
      <div className="p-4">
        <h2
          id="latest-curation-heading"
          className="text-xs font-bold uppercase tracking-[0.18em] text-ink2"
        >
          Latest curation
        </h2>
        <p className="mb-2 mt-1.5 line-clamp-2 text-base font-bold leading-snug text-ink-plus">
          {clip.caption}
        </p>
        <CreatorCredit video={clip} />
        <CurationChips clip={clip} />
        <CuratorNote clip={clip} preview />
        <CurationContextBy clip={clip} />
        <Link
          href={topicHref(clip.topicTitle)}
          className="mt-1 inline-flex min-h-[44px] items-center text-sm font-bold text-link hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link"
        >
          <span>
            See it on {clip.topicTitle} <span aria-hidden>→</span>
          </span>
        </Link>
      </div>
    </section>
  );
}

/** The same card before its video arrives: the frame and bars where the picture and words will be, so
 *  the page below it doesn't move. */
export function FeaturedCurationSkeleton() {
  return (
    <div aria-hidden className={CARD}>
      <div className={FRAME}>
        <div className="aspect-video w-full animate-pulse bg-neutral-800" />
      </div>
      <div className="p-4">
        <div className="h-3 w-1/3 bg-hardbox/10" />
        <div className="mt-3 h-4 w-4/5 bg-hardbox/10" />
        <div className="mt-3 h-7 w-1/2 bg-hardbox/10" />
        <div className="mt-3 h-5 w-2/3 bg-hardbox/10" />
        <div className="mt-3 h-[74px] w-full bg-hardbox/10" />
        <div className="mt-4 h-4 w-1/2 bg-hardbox/10" />
      </div>
    </div>
  );
}
