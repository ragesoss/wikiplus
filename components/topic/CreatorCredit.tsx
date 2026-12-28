import type { Creator } from "@/lib/data/types";

/**
 * The creator credit on a card and in the player (CURATION §5.2 / C10): the avatar, the creator's name,
 * and "handle · platform", linking OUT to the creator.
 *
 * Only this line leaves the site. A card's video title sits above it as plain text, so a reader who
 * reaches for the title doesn't land on somebody's channel page.
 *
 * An unresolved add-by-link clip (issue #64) has no `url`, so the credit is a plain span, never an empty
 * link. It carries no handle either, and the second line then shows the platform alone.
 */
export function CreatorCredit({
  video,
  className = "",
}: {
  video: { creator: Creator; platformLabel: string };
  /** Spacing from what sits above. */
  className?: string;
}) {
  const { creator, platformLabel } = video;
  const body = (
    <>
      <span
        aria-hidden
        className={`h-7 w-7 shrink-0 rounded-full border-2 border-hardbox bg-gradient-to-br ${
          creator.avatarGrad ?? "from-brand to-violet"
        }`}
      />
      <span className="min-w-0">
        <span className="block truncate text-[12px] font-bold text-ink-plus">
          {creator.name}
        </span>
        <span className="block truncate text-[11px] text-muted">
          {creator.handle
            ? `${creator.handle} · ${platformLabel}`
            : platformLabel}
        </span>
      </span>
    </>
  );

  return creator.url ? (
    <a
      href={creator.url}
      target="_blank"
      rel="noopener"
      className={`flex items-center gap-2 hover:underline ${className}`}
    >
      {body}
    </a>
  ) : (
    <span className={`flex items-center gap-2 ${className}`}>{body}</span>
  );
}
