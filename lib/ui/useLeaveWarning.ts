"use client";

import { useEffect } from "react";

/**
 * While `unsaved` is true, asks before the browser throws the reader's work away.
 *
 * - Closing or reloading the tab brings up the browser's own question.
 * - Going back inside the site loads no new page, so no such question exists. Where the browser lets a
 *   page hold that step (the Navigation API), it is held and `onBack` asks instead.
 */
export function useLeaveWarning(unsaved: boolean, onBack?: () => void) {
  useEffect(() => {
    if (!unsaved) return;
    const hold = (event: Event) => event.preventDefault();
    const holdBack = (event: Event) => {
      const isBack =
        (event as Event & { navigationType?: string }).navigationType ===
        "traverse";
      if (!onBack || !isBack || !event.cancelable) return;
      event.preventDefault();
      onBack();
    };
    const { navigation } = window as { navigation?: EventTarget };
    window.addEventListener("beforeunload", hold);
    navigation?.addEventListener("navigate", holdBack);
    return () => {
      window.removeEventListener("beforeunload", hold);
      navigation?.removeEventListener("navigate", holdBack);
    };
  }, [unsaved, onBack]);
}
