import { controlInUse } from "./controlInUse";

// The windows open right now, the one on top last. `ModalShell` keeps this list.
//
// Only the window on top answers the keyboard, so one Esc closes one window. And a save can outlive the window
// it was started from: it asks here whether that window is still open, and if it isn't, the page says how the
// save ended (docs/TOPIC_PAGE_DESIGN.md, "Windows that hold a note").

interface OpenWindow {
  /** Gets the focus back when the window closes. */
  opener: HTMLElement | null;
}

const windows: OpenWindow[] = [];
let pageOverflow = "";

/** Puts a window on top and holds the page behind it still. Call it before the focus moves in. */
export function openWindow(): OpenWindow {
  if (windows.length === 0) {
    pageOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  const opened = { opener: controlInUse() };
  windows.push(opened);
  return opened;
}

/** Takes a window off the list and gives the focus back, without scrolling the page. */
export function closeWindow(closed: OpenWindow) {
  const at = windows.indexOf(closed);
  windows.splice(at, 1);
  if (windows.length === 0) document.body.style.overflow = pageOverflow;
  const above = windows[at];
  if (!above) closed.opener?.focus({ preventScroll: true });
  // The window on top was opened from this one, so its opener is gone. It hands over to this one's.
  else if (!above.opener?.isConnected) above.opener = closed.opener;
}

/** The window the reader is in, if one is open. */
export const topWindow = (): OpenWindow | undefined =>
  windows[windows.length - 1];

export const isWindowOpen = (one: OpenWindow | undefined): boolean =>
  one !== undefined && windows.includes(one);

export type { OpenWindow };
