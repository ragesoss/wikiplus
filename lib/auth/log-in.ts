"use client";

import { signIn } from "next-auth/react";
import { useEffect, useState } from "react";
import { currentCallbackUrl } from "@/lib/auth/callback-url";
import { handPlaceToLogin } from "@/lib/ui/historyEntry";

/**
 * Leaves for the login at en.wikipedia.org, which comes back to `callbackUrl`: by default this page, at the
 * spot the reader is on.
 */
export async function logIn(callbackUrl = currentCallbackUrl()): Promise<void> {
  handPlaceToLogin();
  await signIn("wikimedia", { callbackUrl });
}

/**
 * For a login button: whether the login page is on its way, and how to go there.
 *
 * Back from Wikipedia can bring this page back exactly as it was left. `pageshow` fires then, unlike a load,
 * so a reader who didn't log in after all finds the button ready again. So does one whose request got lost.
 */
export function useLogIn() {
  const [connecting, setConnecting] = useState(false);
  useEffect(() => {
    const reset = () => setConnecting(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  return {
    connecting,
    logIn: (callbackUrl?: string) => {
      setConnecting(true);
      logIn(callbackUrl).catch(() => setConnecting(false));
    },
  };
}
