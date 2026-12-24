"use client";

import { useLayoutEffect } from "react";

/** The site-wide title pattern, `<page> - Wiki+plus` (mirrors Wikipedia's own). Keep in step with the
 *  `title.template` in app/layout.tsx, which applies it to every server-rendered title. */
export function pageTitle(name: string): string {
  return `${name} - Wiki+plus`;
}

/**
 * Keep the browser tab on `<name> - Wiki+plus` while the calling component is mounted. Pass `null`
 * while the name isn't known yet: the title the server sent stays put.
 *
 * Next writes the route's own <title> when it hydrates the page's metadata, which can land AFTER this
 * effect has run. So the title is re-applied whenever something else changes it. The observer is torn
 * down in a LAYOUT effect: that cleanup runs inside the commit that unmounts this view, so the next
 * route's title is never overwritten by this one's.
 */
export function useDocumentTitle(name: string | null | undefined): void {
  useLayoutEffect(() => {
    if (!name) return;
    const want = pageTitle(name);
    const apply = () => {
      if (document.title !== want) document.title = want;
    };
    apply();
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(apply);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => observer.disconnect();
  }, [name]);
}
