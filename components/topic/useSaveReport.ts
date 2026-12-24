"use client";

import { useCallback, useRef } from "react";
import { useRequireLogin } from "@/components/auth/useRequireLogin";
import { isAuthRequired, isRateLimited } from "@/lib/auth/auth-error";
import { AUTH_COPY, sessionEnded } from "@/lib/auth/microcopy";
import { isWindowOpen, type OpenWindow } from "@/lib/ui/openWindows";
import { useStatusMessage } from "./StatusMessage";
import type { SubmitOutcome } from "./useCurateSubmit";

/** What wasn't saved, when the window that held the words is gone. */
export type Lost = "your note wasn't saved" | "your changes weren't saved";

/**
 * How a page tells the reader that a save didn't go through (docs/TOPIC_PAGE_DESIGN.md, "Status message" and
 * "When a login runs out"). A topic page and a profile share it, so the same thing is always said the same way.
 *
 * `noteWindow` says whether a window that holds a note is open. No login prompt may cover it: logging in there
 * would load a new page over the note.
 */
export function useSaveReport(noteWindow: boolean) {
  const { requireLogin, showExpiredGate, gateElement } = useRequireLogin();
  const { message, show, clear, clearFailure } = useStatusMessage();
  const noteWindowOpen = useRef(noteWindow);
  noteWindowOpen.current = noteWindow;

  /**
   * A write that didn't take. The page takes its own change back first, then ends here with one of three
   * outcomes: a login that ran out opens the login prompt, the write limit says so calmly, and anything else
   * names what didn't happen.
   */
  const reportFailure = useCallback(
    (
      err: unknown,
      text: string,
      { undo, lost }: { undo?: () => void; lost?: Lost } = {},
    ) => {
      if (isAuthRequired(err)) {
        if (noteWindowOpen.current) {
          show({ kind: "notice", text: sessionEnded(lost) });
        } else {
          clear();
          showExpiredGate(lost);
        }
      } else if (isRateLimited(err)) {
        const loss = lost ? ` ${lost[0].toUpperCase()}${lost.slice(1)}.` : "";
        show({ kind: "notice", text: AUTH_COPY.rateLimit.notice + loss, undo });
      } else {
        show({ kind: "problem", text, undo });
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
      lost?: Lost,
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
    clear,
    clearFailure,
    reportFailure,
    failedSave,
    requireLogin,
    gateElement,
  };
}
