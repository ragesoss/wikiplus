"use client";

import { signIn } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { currentCallbackUrl } from "@/lib/auth/callback-url";
import { handPlaceToLogin } from "@/lib/ui/historyEntry";

/**
 * Leaves for the login at en.wikipedia.org, which comes back to `callbackUrl`: by default this page, at the
 * spot the reader is on.
 */
export async function logIn(callbackUrl = currentCallbackUrl()): Promise<void> {
  // Without a connection, the library would leave for a page that can't load either.
  if (!navigator.onLine) throw new Error("There is no connection.");
  handPlaceToLogin();
  await signIn("wikimedia", { callbackUrl });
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
      setState("connecting");
      logIn(callbackUrl).catch(() => setState("failed"));
    },
  };
}
