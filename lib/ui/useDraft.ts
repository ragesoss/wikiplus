"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Keeps a half-filled form for this tab, so it is still there after a link, Back, or a reload.
 *
 * `draft` is what the form holds now, or null while there is nothing worth keeping, which also forgets what
 * was kept. `restore` gets what was kept under `key`, once, when the form is empty. The browser holds it, so
 * it can be anything, and `restore` has to check it. A null `key` means that nobody knows yet whose form
 * this is, so nothing is read or written. When the key changes with something in the form, that stays on the
 * screen and is kept under the new key only.
 */
export function useDraft(
  key: string | null,
  draft: object | null,
  restore: (kept: unknown) => void,
) {
  const lookedIn = useRef<string | null>(null);
  const json = draft === null ? null : JSON.stringify(draft);

  // Before the browser paints, so the form never flashes empty.
  useLayoutEffect(() => {
    if (key === null) return;
    const before = lookedIn.current;
    const isFirstLook = before !== key;
    lookedIn.current = key;
    try {
      const kept = isFirstLook ? sessionStorage.getItem(key) : null;
      if (kept !== null && json === null) restore(JSON.parse(kept));
      else if (json !== null) {
        if (isFirstLook && before !== null) sessionStorage.removeItem(before);
        sessionStorage.setItem(key, json);
      } else sessionStorage.removeItem(key);
    } catch {
      // No storage (private browsing), or it is full. The form works all the same.
    }
    // `restore` only sets state, so the newest one is as good as the first.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, json]);
}

/** For a form that has been sent: the page may be gone by then, and with it the `useDraft` that kept it. */
export function forgetDraft(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // No storage, so nothing was kept.
  }
}
