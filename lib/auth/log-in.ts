"use client";

import { getCsrfToken, signIn, signOut } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { takeBackLoginFailed } from "@/components/auth/LoginFailed";
import { currentCallbackUrl } from "@/lib/auth/callback-url";
import { LOGIN_FAILED_PATH } from "@/lib/auth/login-failure";
import { handPlaceToLogin } from "@/lib/ui/historyEntry";

/** Found out by trying: `navigator.cookieEnabled` is true as well where the reader has blocked them. */
function keepsCookies(): boolean {
  document.cookie = "wikiplus-try=1; Path=/; SameSite=Lax";
  const kept = document.cookie.includes("wikiplus-try=1");
  document.cookie = "wikiplus-try=; Path=/; SameSite=Lax; Max-Age=0";
  return kept;
}

/** Throws when the server doesn't answer. The library goes on without an answer, and ends up somewhere else. */
async function reachServer(): Promise<void> {
  if (!(await getCsrfToken())) throw new Error("The server doesn't answer.");
}

/**
 * Leaves for the login at en.wikipedia.org, which comes back to `callbackUrl`: by default this page, at the
 * spot the reader is on. Throws when there is no way there.
 */
export async function logIn(callbackUrl = currentCallbackUrl()): Promise<void> {
  // Without cookies no login works, and the page it ends on couldn't say so.
  if (!keepsCookies()) throw new Error("The browser keeps no cookies.");
  // Without a connection, the library would leave for a page that can't load either. A browser can be wrong about
  // having none, so only an answer counts.
  if (!navigator.onLine) await reachServer();
  handPlaceToLogin();
  await signIn("wikimedia", { callbackUrl });
}

/** Logs out and goes to the home page. Throws when the reader is still logged in. */
export async function logOut(): Promise<void> {
  // Without an answer, the library would show the reader as logged out.
  await reachServer();
  const { url } = await signOut({ callbackUrl: "/", redirect: false });
  if (url.includes(LOGIN_FAILED_PATH)) throw new Error("The request got lost.");
  window.location.href = url;
}

/**
 * For a login button: whether the login page is on its way, whether the request for it got lost, and how to go
 * there. The caller says that it got lost, and gives the button the ref.
 *
 * Back from Wikipedia can bring this page back exactly as it was left. `pageshow` fires then, unlike a load,
 * so a reader who didn't log in after all finds the button ready again.
 */
export function useLogIn() {
  const [state, setState] = useState<"ready" | "connecting" | "failed">(
    "ready",
  );
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const reset = () => setState("ready");
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  // The button is disabled while it connects, and a disabled button loses the focus.
  useEffect(() => {
    if (state === "failed" && document.activeElement === document.body)
      button.current?.focus();
  }, [state]);
  return {
    button,
    connecting: state === "connecting",
    failed: state === "failed",
    logIn: (callbackUrl?: string) => {
      takeBackLoginFailed();
      setState("connecting");
      logIn(callbackUrl).catch(() => setState("failed"));
    },
  };
}
