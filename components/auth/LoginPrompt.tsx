"use client";

import Link from "next/link";
import { useId } from "react";
import { ModalHeader } from "@/components/topic/ModalHeader";
import { ModalShell } from "@/components/topic/ModalShell";
import { AUTH_COPY } from "@/lib/auth/microcopy";
import { useLogIn } from "@/lib/auth/log-in";
import { WikiGlyph } from "./WikiGlyph";

// ── LoginPrompt (issue C, design §2 / §9). ────────────────────────────────────────────────
// The gate UI a logged-out contribute attempt resolves to (AC10 / D7): never a dead end, a
// silent no-op, a raw error, or a false "saved." Two forms:
//   - `LoginPromptPanel`  — inline panel (for /contribute).
//   - `LoginPromptDialog` — the same content inside ModalShell (Curate / Add gates, and the
//                            dismiss-gate fallback). Reuses ModalShell verbatim for the
//                            focus-trap / Esc / return-focus a11y (design §7).
// Both render the canonical login button (its click IS the redirect), and say so above it when the request
// for the login page gets lost (design §4). Microcopy (design §5) is passed in verbatim by the caller.

/** The canonical "Log in with Wikipedia" button — its click is the full-page OAuth redirect.
 *  `callbackUrl` is optional: when omitted, the live URL is read at click time (no render-time
 *  useSearchParams, so a prerendered route needs no Suspense bailout — §3). */
function LoginButton({
  login: { button, connecting, logIn },
  callbackUrl,
}: {
  login: ReturnType<typeof useLogIn>;
  callbackUrl?: string;
}) {
  return (
    <button
      ref={button}
      type="button"
      aria-busy={connecting}
      disabled={connecting}
      onClick={() => logIn(callbackUrl)}
      className="hardbox-sm inline-flex min-h-[44px] items-center gap-1.5 border-2 border-hardbox bg-brand px-3 py-2 text-sm font-bold text-white transition hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none disabled:cursor-progress disabled:opacity-80"
    >
      <WikiGlyph className="h-4 w-4 shrink-0" />
      {connecting ? "Connecting…" : "Log in with Wikipedia"}
    </button>
  );
}

/**
 * The gate data disclosure (issue #66, design §3.3–§3.4). Rendered ONCE here, below the gate's own
 * `{body}` and above the error slot, so EVERY gate (contribute / curate / add / dismiss / upvote)
 * inherits the same disclosure with no per-gate drift. A quiet secondary note (hairline top rule,
 * `text-ink2` body, the lead bold for legibility BY WEIGHT — never color), plus a real in-SPA
 * `<Link>` to the anonymous-reachable `/about/data` for the fuller read (AC1/AC2). The WORD "About
 * your data" is the complete accessible label; the trailing `→` is decorative reinforcement.
 */
function GateDataNotice() {
  return (
    <div className="border-t border-hardbox/15 pt-3">
      <p className="text-[12px] leading-relaxed text-ink2">
        <span className="font-bold text-ink-plus">{AUTH_COPY.dataNotice.gateLead}</span>{" "}
        {AUTH_COPY.dataNotice.gateBody}
      </p>
      <Link
        href="/about/data"
        className="mt-0.5 inline-flex min-h-6 items-center gap-1 text-[12px] font-bold text-link hover:underline focus-visible:underline"
      >
        {AUTH_COPY.dataNotice.gateLinkLabel}
        <span aria-hidden>→</span>
      </Link>
    </div>
  );
}

/** Says that the request for the login page got lost (design §4 / §8). Full sentence, never color alone. In the
 *  page from the start, because screen readers only announce changes to a live region they already know. */
function FailureNotice({ failed }: { failed: boolean }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={
        failed
          ? "border-2 border-accred bg-danger-wash px-3 py-2 text-[12px] font-semibold text-accred"
          : "sr-only"
      }
    >
      {failed && AUTH_COPY.errors.provider}
    </p>
  );
}

/** Inline gate panel — replaces the /contribute form when logged out (design §2a). */
export function LoginPromptPanel({
  title,
  body,
  callbackUrl,
  secondaryHref,
  secondaryLabel,
}: {
  title: string;
  body: string;
  callbackUrl?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}) {
  const login = useLogIn();
  return (
    <section className="plus-card overflow-hidden">
      <div className="flex items-center gap-2 border-b-2 border-hardbox bg-brand px-3 py-2 text-white">
        <WikiGlyph className="h-5 w-5 shrink-0" />
        <h2 className="plus-disp text-lg font-bold">{title}</h2>
      </div>
      <div className="space-y-4 p-4">
        <p className="text-sm leading-relaxed text-ink2">{body}</p>
        <GateDataNotice />
        <FailureNotice failed={login.failed} />
        <div className="flex flex-wrap items-center gap-3">
          <LoginButton login={login} callbackUrl={callbackUrl} />
          {secondaryHref && secondaryLabel && (
            <Link
              href={secondaryHref}
              className="inline-flex min-h-[44px] items-center text-sm font-bold text-link hover:underline"
            >
              {secondaryLabel}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

/** Modal gate — the same content inside ModalShell (Curate / Add / dismiss-fallback, §2b–d). */
export function LoginPromptDialog({
  title,
  body,
  callbackUrl,
  onClose,
}: {
  title: string;
  body: string;
  callbackUrl?: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const login = useLogIn();
  return (
    <ModalShell onClose={onClose} labelledBy={titleId} className="w-full max-w-md">
      <div className="plus-card max-h-[90vh] overflow-y-auto">
        <ModalHeader titleId={titleId} title={title} onClose={onClose} />
        <div className="space-y-4 p-4">
          <p className="text-sm leading-relaxed text-ink2">{body}</p>
          <GateDataNotice />
          <FailureNotice failed={login.failed} />
          <div className="flex flex-wrap gap-2">
            <LoginButton login={login} callbackUrl={callbackUrl} />
            <button
              type="button"
              onClick={onClose}
              className="border-2 border-hardbox bg-surface-raised px-3 py-2 text-sm font-bold text-ink-plus"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
