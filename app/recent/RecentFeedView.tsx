"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { focusMainContent } from "@/components/chrome/SkipLink";
import {
  FeedPanel,
  FeedShell,
  FeedSkeleton,
  type FeedKey,
} from "@/components/recent/FeedShell";
import { RecentFeedItem } from "@/components/recent/RecentFeedItem";
import { store } from "@/lib/data";
import { RECENT_PAGE_DEFAULT, type ContributorClip } from "@/lib/data/types";
import { controlInUse } from "@/lib/ui/controlInUse";
import { useReadingPlace } from "@/lib/ui/useReadingPlace";
import { whileSaving } from "@/lib/ui/whileSaving";

// The recent-curations feed view (`/recent`, issue #160 / design). The first NON-topic-centric
// surface: a single full-viewport vertical snap-scroll of the clips most recently CURATED across the
// whole site, newest first, click-to-play, paged by an opaque keyset cursor. It composes the
// universal projector header (host="page") and is fully browsable LOGGED-OUT (§5/§6).
//
// SCROLL MODEL (§3.1): a vertical, mandatory-snap track that fills the window below the header and the
// feed's name row (FeedShell); each item is exactly one track tall, so a snap stop never cuts a video
// or a note. Snap is a native SETTLING behavior layered on ordinary scrolling — we do NOT hijack the
// wheel/keys; Tab/arrows/Page move normally and snap settles the result. Every item also has visible
// Next / Previous buttons, for a reader who doesn't know the page scrolls.
//
// PLAYBACK (§3.2/§3.3): click-to-play embed facade with a SINGLE ACTIVE PLAYER (playing a second
// clip stops the first) AND auto-pause on scroll-away (an IntersectionObserver tears a playing
// off-screen item back to its poster). This is NOT autoplay — the next item never auto-starts.
//
// PAGINATION (§3.4): an IntersectionObserver SENTINEL a screenful before the end fetches the next
// page; a keyboard/AT "Show more" button at the tail is the always-present fallback. Pages APPEND —
// loaded items never reorder. A reader who has reached the tail by then goes on to the first new item.
// `nextCursor === null` ⇒ the end-of-feed marker.

type FeedState = "loading" | "empty" | "error" | "populated";
type TailState = "idle" | "loading" | "error" | "end";

// ── Feed SCOPE (issue #162). ─────────────────────────────────────────────────────────────────────
// The one feed body serves BOTH `/recent` (the whole-site discovery feed, #160) and `/watchlist` (the
// per-user feed of curations on watched topics, #162). The scroll/playback/pagination/a11y model is
// IDENTICAL — only the data source + a little copy differ — so the difference is captured in a small
// `FeedScope` the view is parameterized by, NOT a forked component (the issue's "reuse, don't rebuild"
// contract). The route picks the scope; `/recent` defaults to `recentScope`.
export interface FeedPage {
  items: ContributorClip[];
  nextCursor: string | null;
  /** Watchlist only (#162): how many topics the viewer watches — distinguishes the two empties. */
  watchedTopicCount?: number;
}
export interface FeedScope {
  /** Which feed this is: its name in the name row, and the page's <h1> (FeedShell). */
  feed: FeedKey;
  /** The initial-loading announcement + status copy. */
  loadingLabel: string;
  /** The initial-error panel heading + body. */
  errorHeading: string;
  errorBody: string;
  /** The end-of-feed marker's two lines. */
  endPrimary: string;
  endSecondary: string;
  /** Fetch the first page (newest first), of `limit` items if it is given. */
  loadInitial(limit?: number): Promise<FeedPage>;
  /** Fetch the page strictly older than `cursor`. */
  loadMore(cursor: string): Promise<FeedPage>;
  /** Render the zero-items empty panel — scope-specific (the initial page is passed so the watchlist
   *  scope can tell "no topics watched" from "watched but no curations" via `watchedTopicCount`). */
  renderEmpty(page: FeedPage): React.ReactNode;
}

/** The `/recent` scope (#160): the whole-site feed, the original copy + the global recent read. */
export const recentScope: FeedScope = {
  feed: "recent",
  loadingLabel: "Loading recent curations…",
  errorHeading: "Couldn't load the feed",
  errorBody: "Something went wrong loading recent curations.",
  endPrimary: "You're all caught up.",
  endSecondary: "That's every curation, newest first.",
  loadInitial: (limit) => store.listRecentCurations({ limit }),
  loadMore: (cursor) => store.listRecentCurations({ cursor }),
  renderEmpty: () => <RecentEmptyPanel />,
};

/** Where the reader is in a feed: the item in the window, and how many were above it. */
interface FeedPlace {
  item: string;
  above: number;
}

/** The first thing to press at a snap stop: an item's play button, or the tail's button. */
const firstControl = (stop: HTMLElement) =>
  stop.querySelector<HTMLElement>("button, a[href]");

/** Mount-time reduced-motion signal (the SiteHeader/useIsPhone matchMedia pattern). Default false
 *  for SSR; refines after mount. Gates any PROGRAMMATIC smooth scroll (§3.1/§8.5). */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduced(mql.matches);
    apply();
    if (mql.addEventListener) mql.addEventListener("change", apply);
    else mql.addListener(apply);
    return () => {
      if (mql.removeEventListener) mql.removeEventListener("change", apply);
      else mql.removeListener(apply);
    };
  }, []);
  return reduced;
}

export function RecentFeedView({ scope = recentScope }: { scope?: FeedScope }) {
  // The signed-in viewer (already-authenticated client session — no read-path cost). Used ONLY to
  // pass `signedIn` to the CurationBlock (it renders the same feed either way — §6.3); never a gate.
  const { data: session } = useSession();
  const signedIn = typeof session?.user?.contributorId === "number";
  const reduced = useReducedMotion();

  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [tailState, setTailState] = useState<TailState>("idle");
  const [items, setItems] = useState<ContributorClip[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  // The initial page is kept so the scope's empty panel can read scope-specific fields (the
  // watchlist's `watchedTopicCount` distinguishes its two empty states — #162).
  const [initialPage, setInitialPage] = useState<FeedPage | null>(null);
  // Which item is the single active player (its id), or null when nothing plays (§3.3).
  const [playingId, setPlayingId] = useState<string | null>(null);

  const trackRef = useRef<HTMLOListElement>(null);
  const sentinelRef = useRef<HTMLLIElement>(null);
  // Per-item stage elements, so the auto-pause observer can map an intersection back to an id.
  const stageEls = useRef<Map<string, HTMLElement>>(new Map());
  // A loading guard so the sentinel + the "Show more" button can't double-fetch the same page.
  const loadingRef = useRef(false);
  /** The item to show when the ones on their way are in: for a reader who is already waiting for them at the
   *  tail, or who is coming back to the feed. */
  const arriving = useRef<{ index: number; focus: boolean } | null>(null);

  // ── Back to the same video (docs/TOPIC_PAGE_DESIGN.md, "Back to the same spot"). ──
  const returning = useRef<FeedPlace | null>(null);
  useReadingPlace<FeedPlace>({
    describe: () => {
      const track = trackRef.current;
      if (!track) return null;
      // Every item is one track tall, and so is the tail after the last one.
      const above = Math.min(
        Math.round(track.scrollTop / (track.clientHeight || 1)),
        items.length - 1,
      );
      return { item: items[above].id, above };
    },
    onReturn: (place) => {
      returning.current = place;
    },
  });

  // ── The initial load (the first page). Honest states: error > loading > empty > populated
  //    (§4.5). A read failure shows the error panel rather than hanging on "Loading…" forever. ──
  const loadInitial = useCallback(async () => {
    loadingRef.current = true;
    setFeedState("loading");
    setTailState("idle");
    try {
      // A reader who is coming back needs everything down to their video, and a page more.
      const back = returning.current;
      const page = await scope.loadInitial(
        back ? back.above + RECENT_PAGE_DEFAULT : undefined,
      );
      const index = page.items.findIndex((clip) => clip.id === back?.item);
      if (index > 0) arriving.current = { index, focus: false };
      returning.current = null;
      setInitialPage(page);
      setItems(page.items);
      setCursor(page.nextCursor);
      if (page.items.length === 0) {
        setFeedState("empty");
      } else {
        setFeedState("populated");
        setTailState(page.nextCursor ? "idle" : "end");
      }
    } catch {
      setFeedState("error");
    } finally {
      loadingRef.current = false;
    }
  }, [scope]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // ── Load the next page (the cursor path). Shared by the sentinel + the "Show more" button + the
  //    tail "Try again". APPENDS — never reorders loaded items (a playing item is never yanked). ──
  const loadMore = useCallback(async () => {
    if (loadingRef.current || cursor === null) return;
    loadingRef.current = true;
    setTailState("loading");
    try {
      const page = await scope.loadMore(cursor);
      const track = trackRef.current;
      const tail = sentinelRef.current;
      if (track && tail && page.items.length > 0) {
        const focus = tail.contains(controlInUse());
        const inView =
          track.scrollTop + track.clientHeight / 2 > tail.offsetTop;
        // The first new item takes the tail's place in the track.
        if (focus || inView)
          arriving.current = { index: track.children.length - 1, focus };
      }
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
      setTailState(page.nextCursor ? "idle" : "end");
    } catch {
      setTailState("error");
    } finally {
      loadingRef.current = false;
    }
  }, [cursor, scope]);

  // The items are in: show the one the reader is waiting for. Someone at the tail goes on to the first new
  // item, and so does the focus if it was on the tail's button. Left alone, the browser keeps the tail in
  // view, which would load every page there is.
  useLayoutEffect(() => {
    const next = arriving.current;
    arriving.current = null;
    const track = trackRef.current;
    if (!next || !track) return;
    const stop = track.children[next.index] as HTMLElement;
    track.scrollTop = stop.offsetTop;
    if (next.focus) firstControl(stop)?.focus({ preventScroll: true });
  }, [items]);

  // ── The infinite-scroll sentinel (§3.4): when it scrolls into view, fetch the next page. The
  //    keyboard/AT "Show more" button (rendered in the tail) is the always-present fallback for a
  //    non-scroll user or a stalled observer. Re-armed whenever the cursor / tail state changes. ──
  useEffect(() => {
    if (feedState !== "populated") return;
    if (tailState !== "idle") return; // not loading, not errored, not ended
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMore();
      },
      // A screenful of root margin so the next page is fetched BEFORE the reader hits the end.
      { root: trackRef.current, rootMargin: "100% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [feedState, tailState, loadMore]);

  // ── Auto-pause on scroll-away (§3.3). One IntersectionObserver over the item stages: when the
  //    PLAYING item's stage leaves the active window (mostly off-screen), tear its iframe down back
  //    to the poster so audio never trails. This is NOT autoplay — it only STOPS the one the reader
  //    walked away from; the next item never auto-starts. Re-evaluated when the playing id changes. ──
  useEffect(() => {
    if (playingId === null) return;
    if (typeof IntersectionObserver === "undefined") return;
    const el = stageEls.current.get(playingId);
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          // Below half-visible ⇒ the reader has scrolled away ⇒ stop playback (poster returns).
          if (!entry.isIntersecting || entry.intersectionRatio < 0.5) {
            setPlayingId((cur) => (cur === playingId ? null : cur));
          }
        }
      },
      { root: trackRef.current, threshold: [0, 0.5, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [playingId]);

  // Move to one snap stop — an item, or the tail after the last one — and put focus on the first thing
  // to press there (an item's play affordance; the tail's button), so a keyboard user travels with the
  // page. Drives Next / Previous and the end marker's "Back to top" (§4.4). A programmatic scroll
  // respects reduced motion (jump, not animate — §8.5).
  const goToStop = useCallback(
    (index: number) => {
      const track = trackRef.current;
      const stop = track?.children[index] as HTMLElement | undefined;
      if (!track || !stop) return;
      track.scrollTo({
        top: stop.offsetTop,
        behavior: reduced ? "auto" : "smooth",
      });
      firstControl(stop)?.focus({ preventScroll: true });
    },
    [reduced],
  );

  // ── State precedence (§4.5): error > loading > empty > populated. The header always renders. ──
  if (feedState === "loading") {
    return (
      <FeedShell current={scope.feed}>
        <FeedSkeleton label={scope.loadingLabel} />
      </FeedShell>
    );
  }
  if (feedState === "error") {
    return (
      <FeedShell current={scope.feed}>
        <FeedPanel>
          <InitialError
            heading={scope.errorHeading}
            body={scope.errorBody}
            onRetry={() => {
              focusMainContent();
              void loadInitial();
            }}
          />
        </FeedPanel>
      </FeedShell>
    );
  }
  if (feedState === "empty") {
    return (
      <FeedShell current={scope.feed}>
        <FeedPanel>
          {scope.renderEmpty(initialPage ?? { items: [], nextCursor: null })}
        </FeedPanel>
      </FeedShell>
    );
  }

  // ── Populated (§4.4). The snap track: one full-viewport item per curation, then the tail (the
  //    sentinel + the load-more / end-of-feed region). ──
  return (
    <FeedShell current={scope.feed}>
      <ol
        ref={trackRef}
        role="list"
        // Mandatory vertical snap (§3.1). The track takes all the height the shell has left and is the
        // scroller (not the window), so the header and the name row stay put and the
        // IntersectionObservers can use it as their root. `relative` makes it the items' offset
        // parent, which `goToStop` measures against.
        className="relative min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overflow-x-hidden"
      >
        {items.map((clip, i) => (
          <li key={clip.id} className="h-full snap-start">
            <RecentFeedItem
              clip={clip}
              signedIn={signedIn}
              index={i + 1}
              total={items.length}
              isPlaying={playingId === clip.id}
              onPlay={() => setPlayingId(clip.id)}
              onNext={() => goToStop(i + 1)}
              onPrevious={i > 0 ? () => goToStop(i - 1) : undefined}
              registerStage={(el) => {
                if (el) stageEls.current.set(clip.id, el);
                else stageEls.current.delete(clip.id);
              }}
            />
          </li>
        ))}

        {/* The tail snap stop: the invisible sentinel + the visible load-more / end region. It is a
            full snap stop so the reader settles on it and the end marker / "Show more" is reachable. */}
        <li
          ref={sentinelRef}
          className="flex h-full snap-start items-center justify-center bg-[var(--color-content-white)] px-5"
        >
          <Tail
            state={tailState}
            endPrimary={scope.endPrimary}
            endSecondary={scope.endSecondary}
            onMore={() => void loadMore()}
            onBackToTop={() => goToStop(0)}
          />
        </li>
      </ol>
    </FeedShell>
  );
}

// ── Empty (§4.2): the read succeeded with ZERO items (the bootstrap state). A light-register panel
//    that sends the reader to find a topic — the honest path (you curate ON a topic). Mirrors the
//    home page's empty "Recently curated" voice so the two surfaces read as one product. ──
function RecentEmptyPanel() {
  return (
    <div className="w-full max-w-[460px] border-2 border-hardbox bg-surface-raised p-6 text-center shadow-[4px_4px_0_var(--color-hardbox-offset)]">
      <h2 className="plus-disp text-xl font-bold text-ink-plus">
        No curations yet
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink2">
        The recent feed shows videos as people curate them onto topics across
        wiki+. Be the first — find a topic and add a video with a context note.
      </p>
      <Link
        href="/"
        className="mt-5 inline-flex min-h-[48px] items-center gap-2 border-2 border-hardbox bg-brand px-5 py-2.5 text-base font-bold text-white shadow-[4px_4px_0_var(--color-hardbox-offset)] transition hover:translate-x-1 hover:translate-y-1 hover:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hardbox"
      >
        Find a topic <span aria-hidden>→</span>
      </Link>
    </div>
  );
}

// ── Error (initial read failed, §4.3): an honest line + a Try-again button (one keyboard action),
//    never a spinner-forever. The header still renders (FeedShell provides it). ──
function InitialError({
  heading,
  body,
  onRetry,
}: {
  heading: string;
  body: string;
  onRetry: () => void;
}) {
  return (
    <div className="w-full max-w-[460px] border-2 border-hardbox bg-surface-raised p-6 text-center shadow-[4px_4px_0_var(--color-hardbox-offset)]">
      <h2 className="plus-disp text-xl font-bold text-ink-plus">{heading}</h2>
      <p className="mt-2 text-sm leading-relaxed text-ink2">{body}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-5 inline-flex min-h-[48px] items-center border-2 border-hardbox bg-surface-raised px-5 py-2.5 text-base font-bold text-ink-plus shadow-[4px_4px_0_var(--color-hardbox-offset)] transition hover:translate-x-1 hover:translate-y-1 hover:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hardbox"
      >
        Try again
      </button>
    </div>
  );
}

// ── The tail region (§3.5 / §4.4) — the load-more status that doubles as the keyboard fallback. It
//    is an aria-live polite region. It is one button whose words change, so it keeps the focus from one
//    state to the next:
//      idle    → "Show more curations" (keyboard/AT + stalled-observer fallback; the invisible sentinel
//                drives normal scroll).
//      loading → "Loading more curations…" (aria-busy), and pressing it does nothing.
//      error   → "Couldn't load more curations." with "Try again" (loaded items stay).
//      end     → the end-of-feed marker + "Back to top".
const TAIL_BUTTON: Record<TailState, string> = {
  idle: "Show more curations",
  loading: "Loading more curations…",
  error: "Try again",
  end: "Back to top",
};

function Tail({
  state,
  endPrimary,
  endSecondary,
  onMore,
  onBackToTop,
}: {
  state: TailState;
  endPrimary: string;
  endSecondary: string;
  onMore: () => void;
  onBackToTop: () => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-busy={state === "loading"}
      className="w-full max-w-[460px] text-center"
    >
      {state === "end" && (
        <div className="mb-5">
          <p className="plus-disp text-lg font-bold text-ink-plus">
            {endPrimary}
          </p>
          <p className="mt-1 text-sm text-ink2">{endSecondary}</p>
        </div>
      )}
      {state === "error" && (
        <p className="mb-3 text-sm font-bold text-ink-plus">
          Couldn&apos;t load more curations.
        </p>
      )}
      <button
        type="button"
        onClick={state === "end" ? onBackToTop : onMore}
        className={`inline-flex min-h-[44px] items-center justify-center border-2 border-hardbox bg-surface-raised px-4 py-2 text-sm font-bold text-ink-plus shadow-[3px_3px_0_var(--color-hardbox-offset)] transition hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hardbox aria-disabled:cursor-default aria-disabled:border-transparent aria-disabled:bg-transparent aria-disabled:font-semibold aria-disabled:text-ink2 aria-disabled:shadow-none aria-disabled:hover:translate-x-0 aria-disabled:hover:translate-y-0 ${state === "end" ? "" : "w-full"}`}
        {...whileSaving(state === "loading")}
      >
        {TAIL_BUTTON[state]}
      </button>
    </div>
  );
}
