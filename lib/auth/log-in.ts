"use client";

import { signIn } from "next-auth/react";
import { currentCallbackUrl } from "@/lib/auth/callback-url";
import { handPlaceToLogin } from "@/lib/ui/historyEntry";

/**
 * Leaves for the login at en.wikipedia.org, which comes back to `callbackUrl`: by default this page, at the
 * spot the reader is on.
 */
export function logIn(callbackUrl = currentCallbackUrl()): void {
  handPlaceToLogin();
  void signIn("wikimedia", { callbackUrl });
}
