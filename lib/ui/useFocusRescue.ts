"use client";

import { useCallback, useEffect, useRef } from "react";
import { controlInUse, focusIsNowhere } from "./controlInUse";
import { isWindowOpen, type OpenWindow } from "./openWindows";

/**
 * An update can take the control that has the focus off the page: its card leaves, or a button gives way to
 * what it loaded. The browser then drops the focus to the top of the page, and a keyboard reader starts over.
 *
 * Call the returned function just before such an update, with where the focus should go if that happens. It
 * goes there only then, so a save that ends late never takes the cursor away from what the reader is doing by
 * now. An update that comes from a window names it (`from`): the rescue waits until that window has closed,
 * because closing hands the focus back to the page.
 */
export function useFocusRescue() {
  const waiting = useRef<{
    control: HTMLElement;
    /** What has the focus while that control is in use: the control itself, or in Safari what it sits in. */
    focused: Element | null;
    next: () => void;
    from?: OpenWindow;
  } | null>(null);

  // After every update, since any of them may be the one. A window that closes gives its focus back in its
  // effect's cleanup, and React runs all of those before this.
  useEffect(() => {
    const rescue = waiting.current;
    if (!rescue || isWindowOpen(rescue.from)) return;
    if (controlInUse() === rescue.control) return; // This update wasn't the one.
    waiting.current = null;
    const dropped =
      focusIsNowhere() || document.activeElement === rescue.focused;
    if (dropped && !rescue.control.isConnected) rescue.next();
  });

  return useCallback((next: () => void, from?: OpenWindow) => {
    waiting.current = {
      control: controlInUse(),
      focused: document.activeElement,
      next,
      from,
    };
  }, []);
}
