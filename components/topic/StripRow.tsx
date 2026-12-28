"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
} from "react";

/** What the row comes to rest at (`.general-scroller` in globals.css): its items, and the cards in them. */
const PLACES = ":scope > li, [data-card]";
/** The room a card needs beside it to be clear of a button at the end of the row, in px. */
const END_ROOM = 56;

/**
 * The General strip's scrolling row, with a button at each end for a mouse (docs/TOPIC_PAGE_DESIGN.md,
 * "The General strip").
 *
 * A trackpad or a finger scrolls the row sideways; a plain mouse wheel can't. So when there is more to see,
 * "‹" and "›" sit at the ends, level with the thumbnails. Each one leaves the page when its end is reached.
 * CSS shows them only where there is a mouse and room for them (`.strip-step`), and the row's scroll
 * snapping lands every move with a card at the content edge.
 *
 * The keyboard needs neither: Tab brings each card into view.
 */
export function StripRow({
  prefersReduced = false,
  children,
}: {
  /** Reduced motion: a press jumps instead of gliding. */
  prefersReduced?: boolean;
  /** The row's `<li>` items. */
  children: ReactNode;
}) {
  const row = useRef<HTMLUListElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const forward = useRef<HTMLButtonElement>(null);
  // What is out of view on each side.
  const [more, setMore] = useState({ before: false, after: false });

  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    // A pixel of slack: scroll positions are fractional on scaled displays.
    const before = el.scrollLeft > 1;
    const after = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setMore((prev) =>
      prev.before === before && prev.after === after ? prev : { before, after },
    );
  }, []);

  // The row's own width changes with the window; its content changes when a card comes or goes.
  useEffect(() => {
    const el = row.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [measure]);
  useEffect(measure);

  // The row opens at its beginning, and stays there when something comes in ahead of its first item: the
  // search buttons arrive with the reader's session, and a newly curated video goes first. Snapping would
  // follow the item it rests on and leave the new one out of view, so it lets go while that is laid out.
  const first = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const before = first.current;
    first.current = el.firstElementChild;
    if (!before || before === first.current || more.before) return;
    el.style.scrollSnapType = "none";
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        el.style.scrollSnapType = "";
      }),
    );
  });

  // The pressed button can be the one that leaves the page. Its partner takes the focus, so a keyboard
  // user isn't dropped at the top of the document.
  const pressed = useRef<"back" | "forward" | null>(null);
  useEffect(() => {
    const left = pressed.current;
    if (!left || document.activeElement !== document.body) return;
    pressed.current = null;
    const partner = left === "forward" ? back : forward;
    partner.current?.focus({ preventScroll: true });
  }, [more]);

  // Tab can reach a card that is only partly in the row, and browsers leave it there once a sliver of it
  // shows. So the row brings the whole card in.
  const showFocused = (e: FocusEvent<HTMLUListElement>) => {
    const el = row.current;
    if (!el || !e.target.matches(":focus-visible")) return;
    const places = Array.from(el.querySelectorAll(PLACES));
    // The innermost one that holds the control.
    const item = places.filter((place) => place.contains(e.target)).pop();
    if (!item) return;
    const edge = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    const room = Math.min(edge, END_ROOM);
    // Places are measured from the row's own beginning, however far it is scrolled.
    const zero = el.getBoundingClientRect().left - el.scrollLeft;
    const startOf = (place: Element) =>
      place.getBoundingClientRect().left - zero;
    const start = startOf(item);
    const end = start + item.getBoundingClientRect().width;
    // The whole item shows while the row is scrolled between these two.
    const min = end + room - el.clientWidth;
    const max = start - room;
    if (el.scrollLeft >= min && el.scrollLeft <= max) return;
    // Going back, the item comes to the content edge. Going on, the row moves to the first resting place that
    // shows all of it.
    const own = start - edge;
    const onward = places
      .map((place) => startOf(place) - edge)
      .find((left) => left >= min);
    el.scrollTo({
      left: el.scrollLeft > max ? own : Math.min(onward ?? own, own),
    });
  };

  const step = (direction: "back" | "forward") => {
    const el = row.current;
    if (!el) return;
    pressed.current = direction;
    el.scrollBy({
      left: (direction === "forward" ? 1 : -1) * el.clientWidth * 0.8,
      behavior: prefersReduced ? "auto" : "smooth",
    });
  };

  return (
    <div className="relative">
      <ul
        ref={row}
        role="list"
        onScroll={measure}
        onFocus={showFocused}
        className="general-scroller relative flex items-start gap-2 overflow-x-auto"
      >
        {children}
      </ul>
      {more.before && (
        <button
          ref={back}
          type="button"
          onClick={() => step("back")}
          aria-label="Previous videos"
          className="strip-step focus-inside left-2"
        >
          <span aria-hidden>‹</span>
        </button>
      )}
      {more.after && (
        <button
          ref={forward}
          type="button"
          onClick={() => step("forward")}
          aria-label="More videos"
          className="strip-step focus-inside right-2"
        >
          <span aria-hidden>›</span>
        </button>
      )}
    </div>
  );
}
