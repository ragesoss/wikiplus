"use client";

import { useSession } from "next-auth/react";
import { useCallback, useState } from "react";
import {
  AUTH_COPY,
  comeRightBack,
  sessionEnded,
  type GateKind,
} from "@/lib/auth/microcopy";
import { LoginPromptDialog } from "./LoginPrompt";

// ── useRequireLogin (issue C, design §2 "implementation seam" / §9). ──────────────────────
// The single gate decision shared by every contribute entry point in TopicView (promote /
// curateFirst / onAdd / dismiss). `requireLogin({ gate, action })`:
//   - SIGNED IN  → runs `action()` immediately (the real modal opens / the dismiss runs).
//   - SIGNED OUT → opens the right `LoginPromptDialog` (gate-at-trigger, design §2; the action
//                  is NOT auto-resumed on return — UX-2) with the current URL as callbackUrl.
// It also exposes `showExpiredGate()` so a boundary `AuthRequiredError` caught mid-action
// (a session that expired between render and click) is surfaced as the expired-session gate
// (design §2d — "Log in again"), not a raw error. It serves single-step actions; a form that holds a
// note stays open and shows `SessionEndedNotice`, because closing it would throw the note away.
//
// The hook returns `{ requireLogin, showExpiredGate, signedIn, gateElement }`. The host renders
// `gateElement` once; it is the modal (null when no gate is open).

interface OpenGate {
  title: string;
  body: string;
  /** What this prompt says is lost. The words stay while it is open, so a later failure adds to them. */
  lost?: string;
}

export function useRequireLogin() {
  const { status } = useSession();
  const signedIn = status === "authenticated";

  const [gate, setGate] = useState<OpenGate | null>(null);

  /** Run `action` if signed in, else open the gate for `kind` (no auto-resume on return). */
  const requireLogin = useCallback(
    ({ gate: kind, action }: { gate: GateKind; action: () => void }) => {
      if (status === "authenticated") {
        action();
        return;
      }
      const copy = AUTH_COPY.gates[kind];
      setGate({ title: copy.title, body: copy.body });
    },
    [status]
  );

  /** Surface the expired-session gate (a boundary rejection mid-action — §2d/§4). `lost` names what went
   *  with a window that had closed by then. */
  const showExpiredGate = useCallback((lost?: string) => {
    setGate((open) => {
      const all = [open?.lost, lost].filter(Boolean).join(", and ") || undefined;
      return {
        title: AUTH_COPY.expired.title,
        body: `${sessionEnded(all)} ${comeRightBack}`,
        lost: all,
      };
    });
  }, []);

  const gateElement = gate ? (
    <LoginPromptDialog
      title={gate.title}
      body={gate.body}
      onClose={() => setGate(null)}
    />
  ) : null;

  return { requireLogin, showExpiredGate, signedIn, gateElement };
}
