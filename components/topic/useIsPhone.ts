"use client";

import { useMediaQuery } from "@/lib/ui/useMediaQuery";

// `md` (768px) is the established phone-vs-not-phone line in this codebase — the same boundary the
// article-side header switches its search disclosure on (docs/ARCHITECTURE.md "Article rendering").
// The mobile article column's collapse + type/touch layer fires below it (design §4 OQ4).
const MD_BREAKPOINT = 768;

/**
 * True on a phone-width viewport (`< md`, `max-width: 767px`) — the branch that drives the article
 * column's collapsible sections and mobile type/touch scale (design §4 OQ4 / §5.3).
 *
 * The server and the first render that has to agree with it use `false` (the `≥ md` expanded column), so the
 * server's HTML is the same for every screen (AC6). A page that opens in the browser knows from its first
 * render, so going back to a topic on a phone never shows it expanded for a moment.
 */
export function useIsPhone(): boolean {
  return useMediaQuery(`(max-width: ${MD_BREAKPOINT - 1}px)`);
}
