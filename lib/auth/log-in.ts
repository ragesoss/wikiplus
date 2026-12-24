"use client";

import { signIn, signOut } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { takeBackLoginFailed } from "@/components/auth/LoginFailed";
import { currentCallbackUrl } from "@/lib/auth/callback-url";
import { LOGIN_FAILED_PATH } from "@/lib/auth/login-failure";
import { handPlaceToLogin } from "@/lib/ui/historyEntry";

/**
 * Leaves for the login at en.wikipedia.org, which comes back to `callbackUrl`: by default this page, at the
 * spot the reader is on. Throws when there is no way there.
 */
export async function logIn(callbackUrl = currentCallbackUrl()): Promise<void> {
  // Without cookies no login works, and the page it ends on couldn't say so.
  if (!navigator.cookieEnabled)
    throw new Error("The browser keeps no cookies.");
  // Without a connection, the library would leave for a page that can't load either. A browser can be wrong about
  // having none, so this request finds out. It throws if there really is none.
  if (!navigator.onLine) await fetch("/api/auth/csrf/", { cache: "no-store" });
  handPlaceToLogin();
  await signIn("wikimedia", { callbackUrl });
}

/** Logs out and goes to the home page. Throws when the reader is still logged in. */
export async function logOut(): Promise<void> {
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
