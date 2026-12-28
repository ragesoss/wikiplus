"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLeaveWarning } from "@/lib/ui/useLeaveWarning";

// Keeps a half-written note from being lost (docs/TOPIC_PAGE_DESIGN.md, "Windows that hold a note").
// The window hands every way of closing it (Esc, a click outside, ✕, Cancel) to `requestClose`. With
// nothing to lose it closes at once; otherwise a panel over the form asks first, and the note stays in
// view behind it. The form is `inert` while the panel is up, so the panel is all there is to reach.
export function useNoteGuard({
  unsaved,
  editing = false,
  onClose,
}: {
  /** The form holds note text that isn't saved, and isn't being saved right now. */
  unsaved: boolean;
  /** The note is already published, and this form changes it. */
  editing?: boolean;
  onClose: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const hasAsked = useRef(false);

  useLeaveWarning(
    unsaved,
    useCallback(() => setAsking(true), []),
  );

  // Focus starts on the safe answer. "Keep writing" puts the cursor back in the note, where it was.
  useEffect(() => {
    if (asking) keepRef.current?.focus();
    else if (hasAsked.current) {
      formRef.current?.querySelector<HTMLElement>('[name="note"]')?.focus();
    }
    hasAsked.current = asking;
  }, [asking]);

  const titleId = useId();
  const bodyId = useId();

  return {
    /** Spread onto the window's `<form>`. */
    formProps: { ref: formRef, inert: asking },
    /** Close, or ask first. While the panel is up, Esc and a click outside mean "keep writing". */
    requestClose: () => {
      if (asking) setAsking(false);
      else if (unsaved) setAsking(true);
      else onClose();
    },
    /** Render after the `<form>`, inside the same `ModalShell`. */
    panel: asking ? (
      <div className="absolute inset-0 flex items-center justify-center bg-black/50 p-4">
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          className="w-full max-w-xs border-2 border-hardbox bg-surface-raised p-4 shadow-[4px_4px_0_var(--color-hardbox-offset)]"
        >
          <h3
            id={titleId}
            className="plus-disp text-lg font-bold text-ink-plus"
          >
            {editing ? "Discard your changes?" : "Discard your note?"}
          </h3>
          <p id={bodyId} className="mt-1 text-sm leading-relaxed text-ink2">
            {editing
              ? "Your published note stays as it is."
              : "It isn't published yet, and closing this window deletes it."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              ref={keepRef}
              type="button"
              onClick={() => setAsking(false)}
              className="min-h-[44px] border-2 border-hardbox bg-brand px-4 py-2 text-sm font-bold text-white hover:shadow-[2px_2px_0_var(--color-hardbox-offset)]"
            >
              Keep writing
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] border-2 border-hardbox bg-surface-raised px-4 py-2 text-sm font-bold text-ink-plus hover:shadow-[2px_2px_0_var(--color-hardbox-offset)]"
            >
              Discard
            </button>
          </div>
        </div>
      </div>
    ) : null,
  };
}
