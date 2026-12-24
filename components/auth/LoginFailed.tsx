"use client";

import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { tellApp, type ShownStatus } from "@/components/topic/StatusMessage";
import {
  LOGIN_FAILED_COOKIE,
  type LoginFailure,
} from "@/lib/auth/login-failure";
import { AUTH_COPY } from "@/lib/auth/microcopy";
import { closeAppMessage } from "@/lib/ui/appMessages";

let told: ShownStatus | null = null;

function takeBack() {
  if (told) closeAppMessage(told);
  told = null;
}

/** Says in the status message that a login didn't work, in place of an earlier one that didn't either. */
export function tellLoginFailed(failure: LoginFailure) {
  takeBack();
  told = tellApp({
    kind: failure === "cancelled" ? "notice" : "problem",
    text: AUTH_COPY.errors[failure],
  });
}

function readCookie(): LoginFailure | null {
  if (typeof document === "undefined") return null;
  const [, word] =
    document.cookie.match(
      new RegExp(`(?:^|; )${LOGIN_FAILED_COOKIE}=([a-z]+)`),
    ) ?? [];
  return word === "cancelled" || word === "provider" ? word : null;
}
function dropCookie() {
  document.cookie = `${LOGIN_FAILED_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/** On the page that a login comes back to without having worked (app/login-failed/route.ts): says so. */
export function LoginFailed() {
  const page = usePathname();
  const { status } = useSession();
  const [arrival, setArrival] = useState(() => ({
    page,
    failure: readCookie(),
  }));
  // On the next page it is no news.
  if (page !== arrival.page) setArrival({ page, failure: null });

  useEffect(() => {
    if (arrival.failure) dropCookie();
    // Whoever went back to Wikipedia and approved a second time is logged in, whatever became of the second.
    if (arrival.failure && status === "unauthenticated")
      tellLoginFailed(arrival.failure);
    return takeBack;
  }, [arrival, status]);

  return null;
}
