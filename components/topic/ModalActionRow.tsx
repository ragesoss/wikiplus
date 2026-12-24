"use client";

import { useEffect, useRef } from "react";
import { SessionEndedNotice } from "@/components/auth/SessionEndedNotice";
import { AUTH_COPY } from "@/lib/auth/microcopy";
import { whileSaving } from "@/lib/ui/whileSaving";
import type { SubmitErrorKind } from "./useCurateSubmit";

// The shared action area for the Curate, Add, and Edit windows (issue #52 / D1, design §§5–6).
// Renders the in-modal notice (above the buttons, so it is seen at the point of retry) + the
// publish/cancel row, with the publish control's disabled/pending wiring.
//
// The publish button is `disabled` until the preconditions hold (design §3.2 / AC6 / AC10); its
// accessible "why unavailable" reason is wired via `aria-describedby` → the license statement (design
// §3.4). While a write is pending it ignores a press (no double-submit — §5 / AC11) and keeps the focus
// (`whileSaving`). Cancel stays enabled throughout (the user can abandon mid-flight — §5).
//
// THREE notices, one per `errorKind` (issue #57 / D5a, design §5.1 / §4 — AC3):
//   - "generic" (D1): a real server/boundary FAILURE. RED alert (2px accred border,
//     the danger-wash fill, accred text), role="alert" (assertive), and it STEALS FOCUS so a keyboard/SR
//     user lands on it. Copy: `failureMessage`.
//   - "limited" (D5a): the per-identity write rate-limit. A CALM, NON-RED note (2px brand border,
//     pale bg2 fill, ink text), role="status" aria-live="polite" (informational, NOT assertive),
//     and it does NOT steal focus (the user is mid-action; focus stays on the idle publish control
//     they can retry after a moment). Copy: the §3 limit string. NO red, NO gold.
//   - "expired": the login ran out (`SessionEndedNotice`). Calm like the limit, and it takes the focus,
//     because the way forward is a link inside it.
// They are DISTINCT by words, role, and treatment — and the distinction survives with no color (the
// words carry it).
export function ModalActionRow({
  publishIdleLabel,
  publishBusyLabel,
  canPublish,
  pending,
  errorKind,
  failureMessage = "Couldn't publish — please try again.",
  licenseStatementId,
  onCancel,
}: {
  /** e.g. "✓ Publish curation" / "＋ Add & curate" / "✓ Save changes". */
  publishIdleLabel: string;
  /** e.g. "Publishing…" / "Adding…" / "Saving…" (present-progressive busy WORD — §5). */
  publishBusyLabel: string;
  /** Preconditions met (note + agreement + any flow gate). When false, publish is disabled. */
  canPublish: boolean;
  pending: boolean;
  /** Which notice to show above the buttons, if any. */
  errorKind: SubmitErrorKind;
  /** The words for a generic failure. */
  failureMessage?: string;
  /** The always-visible license statement's id — the publish button's `aria-describedby`. */
  licenseStatementId: string;
  onCancel: () => void;
}) {
  const alertRef = useRef<HTMLDivElement>(null);

  // On a generic server error (design §6): send focus to the alert so a keyboard/SR user lands on
  // the message; the modal's focus trap keeps them inside the dialog. Announced via role="alert".
  useEffect(() => {
    if (errorKind === "generic") alertRef.current?.focus();
  }, [errorKind]);

  return (
    <>
      {errorKind === "expired" && <SessionEndedNotice />}
      {errorKind === "limited" && (
        // D5a: calm, non-red, informational — a NOTE, not an alarm (design §5.1 / §5.4).
        <div
          role="status"
          aria-live="polite"
          className="border-2 border-brand bg-surface-2 px-3 py-2 text-[12px] font-semibold text-ink-plus"
        >
          {AUTH_COPY.rateLimit.notice}
        </div>
      )}
      {errorKind === "generic" && (
        // D1: the generic red failure alert (assertive, focus-grabbing).
        <div
          ref={alertRef}
          role="alert"
          tabIndex={-1}
          className="border-2 border-accred bg-danger-wash px-3 py-2 text-[12px] font-semibold text-accred"
        >
          {failureMessage}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={!canPublish && !pending}
          aria-describedby={licenseStatementId}
          className="min-h-[44px] border-2 border-hardbox bg-brand px-3 py-2 text-sm font-bold text-white hover:shadow-[2px_2px_0_var(--color-hardbox-offset)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:shadow-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:shadow-none"
          {...whileSaving(pending)}
        >
          {pending ? publishBusyLabel : publishIdleLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] border-2 border-hardbox bg-surface-raised px-3 py-2 text-sm font-bold text-ink-plus"
        >
          Cancel
        </button>
      </div>
    </>
  );
}
