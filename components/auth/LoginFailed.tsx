"use client";

import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { tellApp, type ShownStatus } from "@/components/topic/StatusMessage";
import {
  LOGIN_FAILED_COOKIE,
  type LoginFailure,
} from "@/lib/auth/login-failure";
import { AUTH_COPY } from "@/lib/auth/microcopy";
import { closeAppMessage } from "@/lib/ui/appMessages";

let told: ShownStatus | null = null;
let corrected: string | null = null;

/** Takes the message away, because it is no news anymore. */
export function takeBackLoginFailed() {
  if (told) closeAppMessage(told);
  told = null;
}

/** Says in the status message that a login or a logout didn't work, in place of what it said about an earlier one. */
export function tellLoginFailed(failure: LoginFailure | "stillSignedIn") {
  takeBackLoginFailed();
  told = tellApp({
    kind: failure === "cancelled" ? "notice" : "problem",
    text: AUTH_COPY.errors[failure],
  });
}

/** For a page that is about to correct its own address: at `href` it is still the same page, so the message stays. */
export function keepLoginFailed(href: string) {
  corrected = new URL(href, window.location.href).pathname;
}

function readCookie(): LoginFailure | null {
  const [, word] =
    document.cookie.match(
      new RegExp(`(?:^|; )${LOGIN_FAILED_COOKIE}=([a-z]+)`),
    ) ?? [];
  return word === "cancelled" || word === "provider" ? word : null;
}
function dropCookie() {
  document.cookie = `${LOGIN_FAILED_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/**
 * On the page that a login comes back to without having worked (app/login-failed/route.ts): says so. Also takes
 * the message away again, which is no news on the next page, nor once the reader has logged in or out.
 */
export function LoginFailed() {
  const page = usePathname();
  const { status } = useSession();
  const last = useRef({ page, status });

  useEffect(() => {
    const before = last.current;
    last.current = { page, status };
    const moved = page !== before.page;
    const wentOn = moved && page !== corrected;
    if (moved) corrected = null;
    if (wentOn) dropCookie();
    if (wentOn || status !== before.status) takeBackLoginFailed();

    const failure = readCookie();
    if (!failure || status === "loading") return;
    dropCookie();
    // Whoever went back to Wikipedia and approved a second time is logged in, whatever became of the second.
    if (status === "unauthenticated") tellLoginFailed(failure);
  }, [page, status]);

  return null;
}
