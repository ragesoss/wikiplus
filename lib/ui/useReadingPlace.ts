"use client";

import { useLayoutEffect, useRef } from "react";
import { keepPlace, pageAddress, takePlace } from "@/lib/ui/historyEntry";

/** How long the window has to be still before its place is kept. */
const STILL_MS = 300;
/** How long a page holds a reader's place while it settles. */
const HOLD_MS = 5000;

/** Keys that do nothing by themselves. */
const MODIFIERS = ["Alt", "Control", "Meta", "Shift"];

/** Whether the app has shown a page before this one. */
let inApp = false;

interface Page<P> {
  /** Where the reader is, or null while the page has nothing to go by. */
  describe: () => P | null;
  /** Called before the page is first painted, when the reader is coming back to `place`. */
  onReturn?: (place: P) => void;
  /** How far down the page `place` is now, or null while the page can't tell. `y` is how far down it was. */
  locate?: (place: P & { y: number }) => number | null;
}

/**
 * Returns readers to the spot they left when they come back to a page with Back, Forward, a reload, or a login
 * (docs/TOPIC_PAGE_DESIGN.md, "Back to the same spot"). A link opens the page at the top. Every page uses this,
 * or one of the two shorter forms below.
 */
export function useReadingPlace<P extends object>(page: Page<P>): void {
  const latest = useRef(page);
  const hold = useRef<(() => void) | null>(null);

  // What the page shows can move the place, so it is held again after every render.
  useLayoutEffect(() => {
    latest.current = page;
    hold.current?.();
  });

  useLayoutEffect(() => {
    const own = pageAddress();
    let timer = 0;
    const keep = () => {
      window.clearTimeout(timer);
      // The address changes before the page does, and then this isn't the page in front.
      if (pageAddress() !== own) return;
      const place = latest.current.describe();
      if (place) keepPlace({ ...place, y: window.scrollY });
    };
    const keepWhenStill = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(keep, STILL_MS);
    };
    // Before the click does anything, in case it is a link, and after, in case it changed the page.
    const onClick = () => {
      keep();
      keepWhenStill();
    };
    // Scrolling something inside the page (the feeds do) doesn't bubble up to the window.
    window.addEventListener("scroll", keepWhenStill, {
      capture: true,
      passive: true,
    });
    window.addEventListener("click", onClick, true);

    const place = takePlace() as (P & { y: number }) | null;
    let letGo: (() => void) | undefined;
    if (place) {
      latest.current.onReturn?.(place);
      if (latest.current.locate) {
        const held = holdWindow(
          () => latest.current.locate!(place),
          place.y,
          keepWhenStill,
        );
        hold.current = held.hold;
        letGo = held.letGo;
        held.hold();
      }
    } else if (inApp && !location.hash) {
      // The router leaves the window where it is if the start of the text is in it. The header is above that.
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    inApp = true;
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", keepWhenStill, { capture: true });
      window.removeEventListener("click", onClick, true);
      letGo?.();
      hold.current = null;
    };
  }, []);
}

/** `useReadingPlace` for a page where the height is enough. `ready`: what the reader was looking at is there. */
export function useReadingHeight(ready: boolean): void {
  useReadingPlace<object>({
    describe: () => (ready ? {} : null),
    locate: ({ y }) => (ready ? y : null),
  });
}

/**
 * Keeps the window at a spot that moves while the page settles. It lets go as soon as the reader does
 * anything, and in any case `HOLD_MS` after the page could first tell where the spot is. `onFound` is called
 * at that point, also when the reader has moved on by then.
 */
function holdWindow(
  locate: () => number | null,
  oldHeight: number,
  onFound: () => void,
) {
  let found = false;
  let at: number | null = null;
  let timer = 0;
  let over = false;

  const hold = () => {
    const height = over && found ? null : locate();
    if (height === null) return;
    if (!found) onFound();
    found = true;
    if (over) return;
    timer ||= window.setTimeout(letGo, HOLD_MS);
    window.scrollTo({ top: height, behavior: "instant" });
    at = window.scrollY;
  };
  const letGo = () => {
    over = true;
    window.clearTimeout(timer);
    for (const el of scrollers) el.style.overflowAnchor = "";
    settling?.disconnect();
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("wheel", onWheel, true);
    window.removeEventListener("touchmove", letGo, true);
    window.removeEventListener("mousedown", onPress, true);
    window.removeEventListener("click", letGo, true);
    window.removeEventListener("keydown", onKey, true);
  };
  // The keys that brought the reader here (Alt+←) may still be down.
  const onKey = ({ key, repeat }: KeyboardEvent) => {
    if (!repeat && !MODIFIERS.includes(key)) letGo();
  };
  // A sideways swipe on a trackpad goes back, and its last events arrive here.
  const onWheel = ({ deltaX, deltaY }: WheelEvent) => {
    if (Math.abs(deltaY) > Math.abs(deltaX)) letGo();
  };
  // A press on the scrollbar is a press on <html>, and no click follows.
  const onPress = ({ target }: MouseEvent) => {
    if (target === document.documentElement) letGo();
  };
  const near = (height: number) => Math.abs(window.scrollY - height) <= 1;
  // Any other scroll that didn't come from here is the reader's too (a screen reader makes them), unless it goes
  // to the height the page had before, or to the end of a page that doesn't reach that far yet: that is the
  // browser, restoring what it remembers.
  const onScroll = () => {
    if (at === null || near(at)) return;
    const end = document.documentElement.scrollHeight - window.innerHeight;
    if (near(oldHeight) || (end < oldHeight && near(end))) hold();
    else letGo();
  };

  // The browser's scroll anchoring would move the window at the same time. Chrome looks for this on the body.
  const scrollers = [document.documentElement, document.body];
  for (const el of scrollers) el.style.overflowAnchor = "none";
  // Pictures and fonts move things without a render.
  const settling =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(hold);
  settling?.observe(document.body);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("wheel", onWheel, { capture: true, passive: true });
  window.addEventListener("touchmove", letGo, { capture: true, passive: true });
  window.addEventListener("mousedown", onPress, true);
  window.addEventListener("click", letGo, true);
  window.addEventListener("keydown", onKey, true);
  return { hold, letGo };
}
