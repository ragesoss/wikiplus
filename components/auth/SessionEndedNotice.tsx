"use client";

import { useEffect, useRef } from "react";
import { currentCallbackUrl } from "@/lib/auth/callback-url";
import { AUTH_COPY } from "@/lib/auth/microcopy";

/**
 * What a form that holds a note says when the login has run out: what happened, that the note is safe,
 * and a way to log in that keeps it so. Logging in here would load a new page over the form, so the link
 * opens this page in a new tab, where the header has the login button. The tabs share the login, and the
 * form then sends as it is.
 *
 * Calm, not red: nothing is broken. As the answer to a submit it takes the focus, because the way
 * forward is inside it. A page that shows it unasked passes `takeFocus={false}`: the reader may be typing.
 */
export function SessionEndedNotice({
  takeFocus = true,
}: {
  takeFocus?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeFocus) ref.current?.focus();
  }, [takeFocus]);
  return (
    <div
      ref={ref}
      role="status"
      tabIndex={-1}
      className="border-2 border-brand bg-surface-2 px-3 py-2 text-[13px] leading-relaxed text-ink-plus"
    >
      <p className="font-semibold">
        {AUTH_COPY.errors.expiredSession} {AUTH_COPY.expired.noteKept}
      </p>
      <a
        href={currentCallbackUrl()}
        target="_blank"
        rel="noopener"
        className="inline-flex min-h-[44px] items-center font-bold text-link underline"
      >
        {AUTH_COPY.expired.newTabLink}&nbsp;<span aria-hidden>↗</span>
      </a>
    </div>
  );
}
