"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRequireLogin } from "@/components/auth/useRequireLogin";
import { isAuthRequired, isRateLimited } from "@/lib/auth/auth-error";
import { AUTH_COPY, sessionEnded } from "@/lib/auth/microcopy";
import { isWindowOpen, type OpenWindow } from "@/lib/ui/openWindows";
import { useStatusMessage } from "./StatusMessage";
import type { SubmitOutcome } from "./useCurateSubmit";

/** The longest title a message quotes. */
const MAX_TITLE = 60;

/** A video's title in quotes. It can be a whole paragraph, so a long one is cut. */
export function quoted(title: string): string {
  const letters = [...title.trim()];
  return letters.length <= MAX_TITLE
    ? `“${letters.join("")}”`
    : `“${letters
        .slice(0, MAX_TITLE - 1)
        .join("")
        .trimEnd()}…”`;
}

// What wasn't saved, when the window that held the words is gone. It names the video: by the time the page
// says it, the reader may be writing the next note.
export const lostNote = (title: string) =>
  `your note on ${quoted(title)} wasn't saved`;
export const lostChanges = (title: string) =>
  `your changes to ${quoted(title)} weren't saved`;

/**
 * How a page tells the reader that a save didn't go through (docs/TOPIC_PAGE_DESIGN.md, "Status message" and
 * "When a login runs out"). A topic page and a profile share it, so the same thing is always said the same way.
 *
 * `noteWindow` says whether a window that holds a note is open. No login prompt may cover it: logging in there
 * would load a new page over the note.
 */
export function useSaveReport(noteWindow: boolean) {
  const { requireLogin, showExpiredGate, gateElement } = useRequireLogin();
  const { message, show, close, clear, clearFailure } = useStatusMessage();
  const noteWindowOpen = useRef(noteWindow);
  noteWindowOpen.current = noteWindow;
  // A save goes on when the reader leaves the page. Its end is still reported here, but a login prompt has no
  // page to open on, and only a loss is still told (`keep`).
  const hasLeft = useRef(false);
  useEffect(() => {
    hasLeft.current = false;
    return () => void (hasLeft.current = true);
  }, []);

  /**
   * A write that didn't take. The page takes its own change back first, then ends here with one of three
   * outcomes: a login that ran out opens the login prompt, the write limit says so calmly, and anything else
   * names what didn't happen. `lost` (`lostNote`, `lostChanges`) says that the reader's words are gone.
   */
  const reportFailure = useCallback(
    (
      err: unknown,
      text: string,
      { undo, lost }: { undo?: () => void; lost?: string } = {},
    ) => {
      const keep = Boolean(lost);
      if (isAuthRequired(err)) {
        if (noteWindowOpen.current || hasLeft.current) {
          show({ kind: "notice", text: sessionEnded(lost), keep });
        } else {
          clear();
          showExpiredGate(lost);
        }
      } else if (isRateLimited(err)) {
        const loss = lost ? ` ${lost[0].toUpperCase()}${lost.slice(1)}.` : "";
        const slowDown = AUTH_COPY.rateLimit.notice + loss;
        show({ kind: "notice", text: slowDown, undo, keep });
      } else {
        show({ kind: "problem", text, undo, keep });
      }
    },
    [clear, show, showExpiredGate],
  );

  /**
   * A save that was started from a window failed. The window says so itself (`useCurateSubmit`, the
   * confirmations), but it may have been closed in the meantime, and then the page does. A confirmation holds
   * no words (`lost`), so it also makes way for the login prompt.
   */
  const failedSave = useCallback(
    (
      err: unknown,
      from: OpenWindow | undefined,
      text: string,
      lost?: string,
    ): SubmitOutcome => {
      const expired = isAuthRequired(err);
      if (!isWindowOpen(from) || (expired && !lost))
        reportFailure(err, text, { lost });
      if (expired) return { outcome: "expired" };
      if (isRateLimited(err)) return { outcome: "limited" };
      throw err;
    },
    [reportFailure],
  );

  return {
    message,
    show,
    close,
    clear,
    clearFailure,
    reportFailure,
    failedSave,
    requireLogin,
    gateElement,
  };
}
