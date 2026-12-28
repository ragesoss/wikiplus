"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  addAppMessage,
  closeAppMessage,
  useAppMessages,
  useAsHost,
} from "@/lib/ui/appMessages";

// The Topic page's one message about what just happened (docs/TOPIC_PAGE_DESIGN.md, "Status message").
// It floats at the bottom of the window, so a reader sees it wherever they have scrolled. One message
// shows at a time, and a new one replaces it, except one that has to be read (`keep`). It never takes focus:
// a screen reader hears it through the polite live region, and a keyboard reader finds it just before the
// General strip.

export interface Status {
  /** `done`: it worked. `notice`: calm information (the write limit). `problem`: it didn't work. */
  kind: "done" | "notice" | "problem";
  text: string;
  /** Takes the action back. A message that offers this stays until it is used, closed, or replaced. */
  undo?: () => void;
  /** The undo is being saved, so its button does nothing. */
  undoing?: boolean;
  /** It belongs to the app, not to the page: only this message says that the reader's words are lost. A later one
   *  covers it, and when that one leaves, this one is back. It goes when the reader closes it, on whatever page
   *  they are by then. */
  keep?: boolean;
}

export type ShownStatus = Status & { id: number };

/** How long a plain "done" message stays. Everything else waits for the reader. */
export const DONE_MS = 6000;

/** Counts for the whole app, so a page can tell which of two messages is newer. */
let lastId = 0;
const numbered = (status: Status): ShownStatus => {
  lastId += 1;
  return { ...status, id: lastId };
};

/** Shows a message that belongs to the app, until `closeAppMessage`. */
export function tellApp(status: Status): ShownStatus {
  const shown = numbered({ ...status, keep: true });
  addAppMessage(shown);
  return shown;
}

export function useStatusMessage() {
  const [latest, setLatest] = useState<ShownStatus | null>(null);
  const ofTheApp = useAppMessages().at(-1) ?? null;
  // The newer of the two. One of the app's can also come in from a page that the reader has left.
  const message =
    ofTheApp && ofTheApp.id > (latest?.id ?? 0) ? ofTheApp : latest;

  const show = useCallback((status: Status) => {
    setLatest(status.keep ? null : numbered(status));
    if (status.keep) tellApp(status);
  }, []);
  /** The reader closed the message that is showing, or its time is up. */
  const close = useCallback(() => {
    if (message?.keep) closeAppMessage(message);
    else setLatest(null);
  }, [message]);
  /** Take away what a fresh action makes stale. */
  const clear = useCallback(() => setLatest(null), []);
  /** The same, for a failure only. A message that offers Undo stays. */
  const clearFailure = useCallback(
    () => setLatest((m) => (m?.kind === "done" || m?.undo ? m : null)),
    [],
  );

  return { message, show, close, clear, clearFailure };
}

const CLOSE = "Dismiss message";

// The word and the glyph carry the type. The bar color only supports them.
const TYPES = {
  done: {
    word: "Done",
    glyph: "✓",
    bar: "bg-sprout",
    ink: "text-accent-sprout",
  },
  notice: {
    word: "Notice",
    glyph: "ⓘ",
    bar: "bg-brand",
    ink: "text-accent-violet",
  },
  problem: {
    word: "Problem",
    glyph: "!",
    bar: "bg-accred",
    ink: "text-accent-red",
  },
} as const;

export function StatusMessage({
  message,
  onClose,
  onFocusLost,
  lift = 0,
  isStandIn = false,
}: {
  message: ShownStatus | null;
  onClose: () => void;
  /** Where focus goes if a button leaves with its message and there is nowhere to give focus back to. */
  onFocusLost: () => void;
  /** Height in px of a player docked at the bottom of the window. The message sits above it. */
  lift?: number;
  /** This isn't the page's own (`AppMessage`). */
  isStandIn?: boolean;
}) {
  useAsHost(!isStandIn);
  const root = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focusInside, setFocusInside] = useState(false);

  // A plain "done" leaves by itself, but never from under the reader's pointer or focus.
  const leaves = message?.kind === "done" && !message.undo && !message.undoing;
  useEffect(() => {
    if (!leaves || hovered || focusInside) return;
    const timer = window.setTimeout(onClose, DONE_MS);
    return () => window.clearTimeout(timer);
  }, [message, leaves, hovered, focusInside, onClose]);

  // Tab brings a control clear of the message (globals.css). How tall that is depends on its words and on the
  // window's width.
  useLayoutEffect(() => {
    const el = root.current;
    if (!message || !el) return;
    const measure = () =>
      document.documentElement.style.setProperty(
        "--message-height",
        `${el.offsetHeight}px`,
      );
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [message]);

  // A button can leave with its message while it has focus. Give focus back to where it came from, so a
  // keyboard reader is never dropped at the top of the page.
  useLayoutEffect(() => {
    if (!focusInside || root.current?.contains(document.activeElement)) return;
    setFocusInside(false);
    if (cameFrom.current?.isConnected)
      cameFrom.current.focus({ preventScroll: true });
    else onFocusLost();
  }, [message, focusInside, onFocusLost]);

  // A page that has loaded can bring a message of its own, which takes the stand-in's place and says the same.
  // If the focus was on ✕, it goes along: after React is done, which hears of no focus while it changes the page.
  useLayoutEffect(() => {
    const el = root.current;
    if (!isStandIn || !el) return;
    return () => {
      if (!el.contains(document.activeElement)) return;
      queueMicrotask(() =>
        document
          .querySelector<HTMLElement>(`[aria-label="${CLOSE}"]`)
          ?.focus({ preventScroll: true }),
      );
    };
  }, [isStandIn]);

  // Ctrl+Z (⌘Z) presses Undo while it is showing: focus may be far down the page, among the cards.
  const undo = message?.undoing ? undefined : message?.undo;
  useEffect(() => {
    if (!undo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() !== "z" ||
        !(e.ctrlKey || e.metaKey) ||
        e.shiftKey ||
        e.altKey
      )
        return;
      const at = e.target instanceof Element ? e.target : null;
      // While typing, Ctrl+Z belongs to the field. While a window is open, the page behind it is inert.
      if (
        at?.closest(
          'input, textarea, select, [contenteditable="true"], [aria-modal="true"]',
        )
      )
        return;
      e.preventDefault();
      undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo]);

  const type = message ? TYPES[message.kind] : null;
  const cell =
    "focus-inside flex min-h-[44px] shrink-0 items-center justify-center border-l-2 border-hardbox font-bold text-ink-plus hover:bg-surface-2";

  return (
    <div
      ref={root}
      role={message ? "region" : undefined}
      aria-label={message ? "Status message" : undefined}
      data-kind={message?.kind}
      style={{ "--status-lift": `${lift}px` } as CSSProperties}
      className={
        message
          ? "status-message fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom)+var(--status-lift))] z-30 flex items-stretch border-2 border-hardbox bg-surface-raised shadow-[4px_4px_0_var(--color-hardbox-offset)] sm:bottom-[calc(1.25rem+env(safe-area-inset-bottom)+var(--status-lift))] sm:left-auto sm:right-5 sm:w-[27rem]"
          : "sr-only"
      }
      onPointerEnter={(e) => setHovered(e.pointerType === "mouse")}
      onPointerLeave={() => setHovered(false)}
      onFocus={(e) => {
        if (!root.current?.contains(e.relatedTarget)) {
          cameFrom.current = e.relatedTarget as HTMLElement | null;
        }
        setFocusInside(true);
      }}
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget)) setFocusInside(false);
      }}
    >
      {type && (
        <>
          <span aria-hidden className={`w-1.5 shrink-0 ${type.bar}`} />
          <span
            aria-hidden
            className={`flex w-9 shrink-0 items-center justify-center text-lg font-extrabold leading-none ${type.ink}`}
          >
            {type.glyph}
          </span>
        </>
      )}
      {/* In the page from the start, because screen readers only announce changes to a live region they
          already know. The key makes a repeated message count as a new one. */}
      <p
        role="status"
        aria-live="polite"
        className="flex min-w-0 flex-1 items-center py-2.5 pr-3 text-sm font-semibold leading-snug text-ink-plus"
      >
        {type && message && (
          <span key={message.id} className="min-w-0">
            <span className="sr-only">{type.word}: </span>
            {message.text}
          </span>
        )}
      </p>
      {message && (message.undo || message.undoing) && (
        <button
          type="button"
          onClick={message.undoing ? undefined : message.undo}
          aria-disabled={message.undoing || undefined}
          aria-keyshortcuts="Control+Z Meta+Z"
          className={`${cell} px-4 text-sm ${message.undoing ? "cursor-default text-ink-plus-2" : ""}`}
        >
          {message.undoing ? "Undoing…" : "Undo"}
        </button>
      )}
      {message && (
        <button
          type="button"
          // The second click of a double click would close the message that has only just come up.
          onClick={(e) => e.detail < 2 && onClose()}
          aria-label={CLOSE}
          className={`${cell} w-11 text-base`}
        >
          <span aria-hidden>✕</span>
        </button>
      )}
    </div>
  );
}
