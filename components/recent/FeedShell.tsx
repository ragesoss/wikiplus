"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { AuthControl } from "@/components/auth/AuthControl";
import { MAIN_CONTENT_ID } from "@/components/chrome/SkipLink";
import { SiteHeader } from "@/components/header/SiteHeader";

// FeedShell — the one layout behind `/recent` and `/watchlist` (docs/design/ux-joy-pass.md §3.4).
//
// It fills the window exactly: the header in its slim state, the 44px name row, then whatever the
// feed is showing. The window itself never scrolls — the feed's own track does — so nothing is ever
// pushed below the bottom edge and no height has to be computed from the header's. While a status
// message shows, the feed ends above it (`--message-room`, globals.css), so "Next" stays in reach.
//
// The NAME ROW says which feed this is and is the way to the other one. The current feed's name is
// the page's visible <h1>; it is marked by `aria-current`, a heavier weight, and an underline, so the
// signal is never color alone.

export type FeedKey = "recent" | "watchlist";

const FEEDS: { key: FeedKey; href: string; label: string }[] = [
  { key: "recent", href: "/recent", label: "Recent curations" },
  { key: "watchlist", href: "/watchlist", label: "Your watchlist" },
];

const NAME_LINK =
  "focus-inside flex h-full items-center border-b-[3px] pt-[3px] text-sm";

export function FeedShell({
  current,
  children,
}: {
  current: FeedKey;
  children: ReactNode;
}) {
  return (
    <div className="flex h-[calc(100dvh-var(--message-room,0px))] flex-col overflow-hidden">
      <SiteHeader host="page" collapsed auth={<AuthControl variant="home" />} />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="flex min-h-0 flex-1 flex-col"
      >
        <nav
          aria-label="Curation feeds"
          className="h-11 shrink-0 border-b-2 border-hardbox bg-surface"
        >
          <ul className="mx-auto flex h-full max-w-[1200px] gap-6 px-5">
            {FEEDS.map(({ key, href, label }) =>
              key === current ? (
                <li key={key}>
                  <h1 className="h-full">
                    <Link
                      href={href}
                      aria-current="page"
                      className={`${NAME_LINK} border-brand font-bold text-ink-plus`}
                    >
                      {label}
                    </Link>
                  </h1>
                </li>
              ) : (
                <li key={key}>
                  <Link
                    href={href}
                    className={`${NAME_LINK} border-transparent text-ink2 hover:text-ink-plus hover:underline`}
                  >
                    {label}
                  </Link>
                </li>
              ),
            )}
          </ul>
        </nav>
        {children}
      </main>
    </div>
  );
}

/** A centred panel in the space the feed's track would fill: the empty, error, and login states. It
 *  scrolls on its own when a short window can't hold it. */
export function FeedPanel({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 overflow-y-auto bg-[var(--color-content-white)] px-5 py-6">
      <div className="m-auto flex w-full justify-center">{children}</div>
    </div>
  );
}

/** The feed before its first page arrives: one item in grey, in the order of `RecentFeedItem` (title, note,
 *  chips, creator) and with its spacing, so the words land where their placeholders were. */
export function FeedSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="min-h-0 flex-1">
      <p className="sr-only" role="status" aria-live="polite">
        {label}
      </p>
      <div aria-hidden className="feed-item">
        <div className="feed-stage">
          <div className="feed-frame-landscape animate-pulse bg-neutral-800" />
        </div>
        <div className="feed-panel bg-[var(--color-content-white)] px-5 py-3">
          <div className="h-5 w-3/4 animate-pulse rounded bg-hardbox/10" />
          <div className="mt-2 border-2 border-hardbox/20 bg-surface-raised p-3">
            <div className="h-20 w-full animate-pulse rounded bg-hardbox/10" />
            <div className="mt-3 h-5 w-2/3 animate-pulse rounded bg-hardbox/10" />
            <div className="mt-3 h-7 w-1/2 animate-pulse rounded bg-hardbox/10" />
          </div>
        </div>
      </div>
    </div>
  );
}
