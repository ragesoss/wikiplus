import { useLayoutEffect, useSyncExternalStore } from "react";
import type { ShownStatus } from "@/components/topic/StatusMessage";

// The messages which say that something the reader wrote is gone (docs/TOPIC_PAGE_DESIGN.md, "Status message").
// They belong to the app, not to a page: a save goes on when the reader leaves the page it was started from, and
// its end has to reach them on the page they are on by then.

const NONE: readonly ShownStatus[] = [];
/** What the reader hasn't closed yet, the newest last. */
let losses = NONE;
/** How many status messages the open page has: one, or none. */
let hosts = 0;

const watchers = new Set<() => void>();
const tell = () => watchers.forEach((watcher) => watcher());
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

export const useLosses = () =>
  useSyncExternalStore(
    watch,
    () => losses,
    () => NONE,
  );

export function addLoss(loss: ShownStatus) {
  losses = [...losses, loss];
  tell();
}
export function closeLoss(closed: ShownStatus) {
  losses = losses.filter((loss) => loss !== closed);
  tell();
}
/** For tests: each one starts like a freshly opened tab. */
export function forgetLosses() {
  losses = NONE;
  tell();
}

/** For a page's own status message: the app doesn't have to add one while it is there (`LostWords`). */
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
