"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { closeWindow, openWindow, topWindow } from "@/lib/ui/openWindows";

// Shared dialog behavior (design §11.4 / AC21): role=dialog aria-modal, focus
// trap, Esc + backdrop close, focus returned to the trigger on close.
//
// The dialog moves the focus twice: in when it opens, and back when it closes, without scrolling the
// page. In between the focus is the reader's. Hosts pass a new `onClose` on every render (a page update,
// a session refresh on coming back from another tab), so it is read through a ref: an effect that
// depended on it would run again and pull the cursor out of a half-written note.
//
// Windows can stack (a login prompt over a player). Only the one on top answers Esc and Tab.
export function ModalShell({
  onClose,
  labelledBy,
  ariaLabel,
  className = "",
  initialFocusSelector,
  children,
  dark = false,
}: {
  onClose: () => void;
  labelledBy?: string;
  ariaLabel?: string;
  className?: string;
  /** Selector (within the dialog) to focus on open; defaults to first focusable. */
  initialFocusSelector?: string;
  children: ReactNode;
  /** Player modal sits on a near-black overlay; form modals on a dimmer one. */
  dark?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const self = openWindow();

    const focusables = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),textarea,input,select,[tabindex]:not([tabindex="-1"])'
        )
      ).filter(
        (el) =>
          !el.closest("[inert]") &&
          (el.offsetParent !== null || el === document.activeElement)
      );

    const initial = initialFocusSelector
      ? dialog.querySelector<HTMLElement>(initialFocusSelector)
      : null;
    (initial ?? focusables()[0] ?? dialog).focus();

    function onKey(e: KeyboardEvent) {
      if (topWindow() !== self) return;
      if (e.isComposing) return; // Esc and Tab belong to the input method while it is composing.
      if (e.key === "Escape") {
        // Closing this window puts the one below on top, and that one must not get this key press too.
        e.stopImmediatePropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      // The focus can be on the dialog itself, or on nothing: what had it may be gone.
      const nowhere = active === dialog || !dialog?.contains(active);
      if (e.shiftKey && (nowhere || active === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (nowhere || active === last)) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      closeWindow(self);
    };
    // Once per opening: see the note on focus above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${
        dark ? "bg-black/80" : "bg-black/60"
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`relative ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
