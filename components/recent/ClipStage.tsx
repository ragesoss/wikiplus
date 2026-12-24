"use client";

import { useState } from "react";
import { PlayTriangle } from "@/components/topic/PlayTriangle";
import type { Clip } from "@/lib/data/types";

// ClipStage — a video that plays where it sits: the click-to-play poster FACADE and, once the reader
// presses play, the embed in the SAME box, so nothing shifts. Shared by the feeds and the home page's
// featured curation, so there is one poster, one play affordance, and one set of embed attributes.
//
// EMBED, NEVER HOST: nothing loads from the platform's player until the reader asks for it. The iframe
// `src` (+autoplay=1), `allow`, and `allowFullScreen` match PinnedPlayer / MobilePlayerDock verbatim.
//
// The caller owns the frame's SIZE (`className`) and the playing state, because only it knows whether
// another clip should stop.

/** Does this clip have a player of its own, or does it open on its platform? */
export function isEmbeddable(clip: Clip): boolean {
  return Boolean(clip.embedUrl);
}

export function ClipStage({
  clip,
  isPlaying,
  onPlay,
  className,
}: {
  clip: Clip;
  isPlaying: boolean;
  onPlay: () => void;
  /** The frame box: its size, aspect ratio, and centering. */
  className: string;
}) {
  const embeddable = isEmbeddable(clip);
  return (
    <div className={`${className} bg-black`}>
      {isPlaying && embeddable ? (
        // autoplay=1 is honest — the reader clicked. allowFullScreen keeps the embed's OWN native
        // fullscreen button (no custom maximize).
        <iframe
          src={
            clip.embedUrl! +
            (clip.embedUrl!.includes("?") ? "&" : "?") +
            "autoplay=1"
          }
          title={clip.caption}
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <StagePoster clip={clip} embeddable={embeddable} onPlay={onPlay} />
      )}
    </div>
  );
}

// ── The click-to-play poster facade (§3.2). The whole poster is the affordance — a large tap/focus
// target. EMBEDDABLE → a <button> that asks the parent to play (mount the iframe). NON-EMBEDDABLE
// (no embedUrl — e.g. TikTok / an unresolved add-by-link clip) → a full-stage link-out <a> opening
// the watch URL in a new tab; a corner pill carries the WORD platformLabel so the reader knows it
// leaves the site (never glyph-alone — §3.2 / §8.4). Either way the curation panel renders fully —
// the note is worth reading even when the clip can't be embedded in place.
function StagePoster({
  clip,
  embeddable,
  onPlay,
}: {
  clip: Clip;
  embeddable: boolean;
  onPlay: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImg = clip.thumbnailUrl && !imgFailed;

  // The shared poster picture: the thumbnail (lazy) with the gradient fallback (the existing
  // VideoThumb fallback behavior — §2.3), an indigo duotone overlay, and the centred play glyph.
  const poster = (
    <>
      {showImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={clip.thumbnailUrl}
          alt=""
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain"
        />
      ) : (
        <span
          aria-hidden
          className={`absolute inset-0 bg-gradient-to-br ${
            clip.thumbGrad ?? "from-brand to-violet"
          }`}
        />
      )}
      {/* Decorative indigo duotone, matching the rail/profile poster language. */}
      <span
        aria-hidden
        className="absolute inset-0 bg-brand/20 mix-blend-multiply"
      />
      {/* The play / link-out glyph, centred. White-on-black ≥ AA (§8.4). */}
      <span
        aria-hidden
        className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white/80 bg-black/55 text-white shadow-[3px_3px_0_rgba(0,0,0,0.4)] transition-transform motion-safe:group-hover:scale-110"
      >
        {embeddable ? (
          <PlayTriangle className="ml-1 h-5 w-4" />
        ) : (
          <span className="text-2xl leading-none">↗</span>
        )}
      </span>
      {/* Non-embeddable corner pill — the WORD platformLabel (never glyph-alone), so the reader
          knows the affordance leaves the site (§3.2 / §8.4). */}
      {!embeddable && (
        <span className="absolute bottom-2 right-2 bg-black/70 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
          ↗ {clip.platformLabel}
        </span>
      )}
    </>
  );

  const shared =
    "group relative flex h-full w-full items-center justify-center overflow-hidden bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

  if (embeddable) {
    return (
      <button
        type="button"
        onClick={onPlay}
        aria-label={`Play: ${clip.caption}`}
        className={shared}
      >
        {poster}
      </button>
    );
  }
  return (
    <a
      href={clip.watchUrl}
      target="_blank"
      rel="noopener"
      aria-label={`Watch on ${clip.platformLabel} (opens in a new tab): ${clip.caption}`}
      className={shared}
    >
      {poster}
    </a>
  );
}
