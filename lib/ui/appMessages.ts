import { useLayoutEffect, useSyncExternalStore } from "react";
import type { ShownStatus } from "@/components/topic/StatusMessage";

// The messages that belong to the app, not to a page (docs/TOPIC_PAGE_DESIGN.md, "Status message"): that something
// the reader wrote is gone, and that a login didn't work. A save goes on when the reader leaves the page it was
// started from, and a login comes back by loading a page anew, so no page can hold on to them.

const NONE: readonly ShownStatus[] = [];
/** What hasn't been closed yet, the newest last. */
let messages = NONE;
/** How many status messages the open page has: one, or none. */
let hosts = 0;

const watchers = new Set<() => void>();
const tell = () => watchers.forEach((watcher) => watcher());
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

export const useAppMessages = () =>
  useSyncExternalStore(
    watch,
    () => messages,
    () => NONE,
  );

/** Use `tellApp` (components/topic/StatusMessage.tsx), which numbers the message. */
export function addAppMessage(message: ShownStatus) {
  messages = [...messages, message];
  tell();
}
export function closeAppMessage(closed: ShownStatus) {
  messages = messages.filter((message) => message !== closed);
  tell();
}
/** For tests: each one starts like a freshly opened tab. */
export function forgetAppMessages() {
  messages = NONE;
  tell();
}

/** For a page's own status message: the app doesn't have to add one while it is there (`AppMessage`). */
export function useAsHost(isHost: boolean) {
  useLayoutEffect(() => {
    if (!isHost) return;
    hosts += 1;
    tell();
    return () => {
      hosts -= 1;
      tell();
    };
  }, [isHost]);
}
export const useHasHost = () =>
  useSyncExternalStore(
    watch,
    () => hosts > 0,
    () => false,
  );
