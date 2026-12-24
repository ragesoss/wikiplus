"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { LoadFailure } from "@/components/chrome/LoadFailure";
import { SiteFooter } from "@/components/chrome/SiteFooter";
import { focusMainContent, MAIN_CONTENT_ID } from "@/components/chrome/SkipLink";
import { AuthControl } from "@/components/auth/AuthControl";
import { SiteHeader } from "@/components/header/SiteHeader";
import { DeleteConfirmDialog } from "@/components/topic/DeleteConfirmDialog";
import { EditModal } from "@/components/topic/EditModal";
import { PlayerModal } from "@/components/topic/PlayerModal";
import { StatusMessage } from "@/components/topic/StatusMessage";
import { ProfileClipRow } from "@/components/profile/ProfileClipRow";
import type { ClipEditFormPatch } from "@/components/topic/curate-clip";
import type { SubmitOutcome } from "@/components/topic/useCurateSubmit";
import {
  lostChanges,
  quoted,
  useSaveReport,
} from "@/components/topic/useSaveReport";
import { store } from "@/lib/data";
import type { Clip, ContributorClip, PublicContributor } from "@/lib/data/types";
import { pluralize } from "@/lib/format";
import { planFocusAfterRemoving } from "@/lib/ui/cards";
import { nameInitial } from "@/lib/ui/nameInitial";
import { topWindow } from "@/lib/ui/openWindows";
import { useDocumentTitle } from "@/lib/ui/useDocumentTitle";
import { useFocusRescue } from "@/lib/ui/useFocusRescue";
import { useReadingHeight } from "@/lib/ui/useReadingPlace";
import { slugToTitle } from "@/lib/wiki/topicRoute";

// The public contributor profile (issue #54 / D3, AC1–AC7). A client view (paralleling TopicView)
// reached from the `/contributor/[username]` route; it reads the public-safe identity + the
// contributor's curated clips through the seam — ANONYMOUS, no login (AC1/AC2) — and renders ONE
// of four states (design §3):
//   - loading   → a neutral skeleton (never a "not found" flash, §3.5)
//   - not-found → "No such contributor" (unknown username OR the `@prototype` stub — AC3/AC4); a
//     FAILED read is a different thing and says so, with a "Try again"
//   - empty     → the identity header + an "hasn't curated any clips yet" line (real, zero clips)
//   - populated → the identity header + the curated-clip list with topic context
//
// "My curations" (Decision 2 / AC5): this is the SAME page everyone sees. When the signed-in
// viewer IS the profile's owner (`session.user.contributorId === profile.id`) it additionally
// reframes the section label to "My curations" and surfaces the owner Edit/Delete affordances
// (§7.3 / §9.3) — reusing D2's EditModal / DeleteConfirmDialog and the unchanged server gate.
// There is NO per-user work on the cached topic read path: these reads run only on this route.

type State = "loading" | "notfound" | "empty" | "populated";

export function ProfileView() {
  const pathname = usePathname();
  // The route is `/contributor/<username>/`; decode the username (slug → space-form, same as a
  // title) so a Wikimedia username with a space (encoded `_`) round-trips. Null for a non-profile
  // path (defensive — the route only matches `/contributor/...`).
  const username = useMemo(() => {
    if (!pathname) return null;
    const m = pathname.match(/^\/contributor\/([^/?#]+)\/?$/);
    return m ? slugToTitle(m[1]) : null;
  }, [pathname]);

  // The signed-in viewer (already-authenticated client session — no read-path cost). Used ONLY to
  // decide owner framing + the owner affordance, the SAME compare D2 uses; never the security gate.
  const { data: session } = useSession();
  const myContributorId = session?.user?.contributorId;

  const [state, setState] = useState<State>("loading");
  const [profile, setProfile] = useState<PublicContributor | null>(null);
  const [clips, setClips] = useState<ContributorClip[]>([]);
  const [readError, setReadError] = useState(false);
  // Each "Try again" on a failed read re-runs it.
  const [attempt, setAttempt] = useState(0);

  // The tab carries the name as its owner spells it, once it is known (the address writes a space as
  // "_"). Until then the server's title, taken from the address, stands.
  useDocumentTitle(profile?.username ?? null);

  useReadingHeight(state !== "loading");

  // Modal state — the same shape TopicView uses for the owner Edit/Delete, plus the player.
  const [player, setPlayer] = useState<Clip | null>(null);
  const [editClip, setEditClip] = useState<ContributorClip | null>(null);
  const [deleteFor, setDeleteFor] = useState<ContributorClip | null>(null);

  // Editing and deleting answer the way they do on a topic page, in the same words.
  const { message, show, close, failedSave, gateElement } = useSaveReport(
    editClip !== null
  );
  const rescueFocus = useFocusRescue();

  // ── Resolve the profile + its clips (anonymous reads through the seam). ──
  useEffect(() => {
    if (username === null) {
      setState("notfound");
      return;
    }
    let alive = true;
    setState("loading");
    setReadError(false);
    (async () => {
      try {
        // `@prototype` (Decision 4) and any unknown username resolve to null → not-found (AC4/AC3).
        const resolved = await store.getContributorByUsername(username);
        if (!alive) return;
        if (!resolved) {
          setProfile(null);
          setClips([]);
          setState("notfound");
          return;
        }
        const cl = await store.listClipsByContributor(resolved.id);
        if (!alive) return;
        setProfile(resolved);
        setClips(cl);
        setState(cl.length > 0 ? "populated" : "empty");
      } catch {
        // A read failure (DB down) must not crash to a blank page: the shell stays, and says the
        // PROFILE couldn't be loaded. That is not the same as "no such contributor", which would be
        // a claim about a person that we haven't checked.
        if (alive) {
          setReadError(true);
          setState("notfound");
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [username, attempt]);

  // Owner = the signed-in viewer is THIS profile's owner (Decision 2 / §7.3). Same id-based
  // compare the server gate uses (no username-collision corner case). Drives the framing + the
  // per-row affordance.
  const isOwner =
    typeof myContributorId === "number" &&
    profile !== null &&
    myContributorId === profile.id;

  // ── The focus anchor of this page (design §9.4): the list's `<h2>`, an analog of TopicView's
  // focusBandHeading(). It is always present — even when the last clip's delete flips the list to the
  // empty state. ──
  const focusListHeading = useCallback(() => {
    const heading = document.querySelector<HTMLElement>("#profile-list-heading");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus({ preventScroll: true });
  }, []);

  // Owner Edit — reuses D2's EditModal + the auth-gated updateClipAction via the seam, then
  // replaces the clip in place (no reload). The row stays, so the focus goes back to its Edit button.
  // Mirrors TopicView.onEditSubmit. A section change re-anchors
  // the clip's "On <Topic> · …" line in place (the row re-renders from the updated object).
  const onEditSubmit = useCallback(
    (patch: ClipEditFormPatch, agreed: boolean): Promise<SubmitOutcome> => {
      const target = editClip;
      if (!target) return Promise.resolve<SubmitOutcome>({ outcome: "added" });
      const from = topWindow();
      return (async () => {
        try {
          const updated = await store.updateClip(target.id, patch, undefined, agreed);
          // `updateClip` returns a `Clip`; preserve the row's topic context (`topicTitle`) which
          // the edit can't change (the parent topic is not editable — D2 editable set).
          setClips((prev) =>
            prev.map((c) =>
              c.id === updated.id ? { ...updated, topicTitle: c.topicTitle } : c
            )
          );
          show({ kind: "done", text: "Saved. Your changes are live." });
          return { outcome: "added" } satisfies SubmitOutcome;
        } catch (err) {
          return failedSave(
            err,
            from,
            `Couldn't save your changes to ${quoted(target.caption)}.`,
            lostChanges(target.caption)
          );
        }
      })();
    },
    [editClip, show, failedSave]
  );

  // Owner Delete — reuses D2's DeleteConfirmDialog + the auth-gated deleteClipAction, then removes
  // the clip (no reload; the last clip flips populated→empty via the state derive below). The row leaves
  // with its Delete button, so the focus moves to the next row, as it does in a topic page's lists.
  const onDeleteConfirm = useCallback((): Promise<SubmitOutcome> => {
    const target = deleteFor;
    if (!target) return Promise.resolve<SubmitOutcome>({ outcome: "added" });
    const from = topWindow();
    return (async () => {
      try {
        await store.deleteClip(target.id);
        rescueFocus(planFocusAfterRemoving(target.id, focusListHeading), from);
        setClips((prev) => {
          const next = prev.filter((c) => c.id !== target.id);
          setState(next.length > 0 ? "populated" : "empty");
          return next;
        });
        show({ kind: "done", text: "Deleted. Your curation is off this topic." });
        return { outcome: "added" } satisfies SubmitOutcome;
      } catch (err) {
        return failedSave(
          err,
          from,
          `Couldn't delete ${quoted(target.caption)} — please try again.`
        );
      }
    })();
  }, [deleteFor, rescueFocus, focusListHeading, show, failedSave]);

  // The Edit modal needs the topic's section list to populate its section <select>. On the
  // profile we don't have the article's sections; pass the clip's own section as the single known
  // option so re-filing to "General" or keeping the current section works (a richer section list
  // would require the article fetch, which the profile route deliberately avoids — read-path
  // discipline). General ⇄ its current section covers the owner's likely edit here.
  const editSections = useMemo(() => {
    if (!editClip || editClip.general || !editClip.sectionSlug) return [];
    return [{ slug: editClip.sectionSlug, title: editClip.sectionLabel ?? "Section" }];
  }, [editClip]);

  return (
    <>
      <ProfileHeader />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="mx-auto max-w-[760px] px-5 py-8"
      >
        {state === "loading" && <ProfileSkeleton />}
        {state === "notfound" &&
          (readError ? (
            <ReadErrorBody
              onRetry={() => {
                focusMainContent();
                setAttempt((n) => n + 1);
              }}
            />
          ) : (
            <NotFoundBody />
          ))}
        {(state === "empty" || state === "populated") && profile && (
          <>
            <IdentityHeader profile={profile} isOwner={isOwner} />
            <StatusMessage
              message={message}
              onClose={close}
              onFocusLost={focusListHeading}
            />
            <h2
              id="profile-list-heading"
              className="plus-disp mt-7 text-xl font-bold text-ink-plus"
            >
              {isOwner ? "My curations" : "Curated clips"}
              <span className="ml-2 align-middle text-sm font-normal text-muted">
                {pluralize(clips.length, "clip")}
              </span>
            </h2>
            {state === "empty" ? (
              <div className="py-10 text-center text-sm text-ink2">
                <p>
                  {isOwner
                    ? "You haven't curated any clips yet."
                    : `${profile.username} hasn't curated any clips yet.`}
                </p>
                {isOwner && (
                  <Link
                    href="/"
                    className="mt-1 inline-flex min-h-[44px] items-center font-bold text-link hover:underline"
                  >
                    Find a topic to curate
                  </Link>
                )}
              </div>
            ) : (
              <ul role="list" className="mt-4 space-y-4">
                {clips.map((clip) => (
                  <li key={clip.id} role="listitem">
                    <ProfileClipRow
                      clip={clip}
                      owned={isOwner}
                      onPlay={setPlayer}
                      onEdit={(c) => setEditClip(c)}
                      onDelete={(c) => setDeleteFor(c)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>

      {/* The slim shared footer (issue #66, design §4.3) — present in every profile state, the
          persistent "About your data" link home (AC2). Matches the profile's reading column. */}
      <SiteFooter containerClassName="mx-auto max-w-[760px] px-5" />

      {player && <PlayerModal clip={player} onClose={() => setPlayer(null)} />}

      {/* Owner-only Edit modal (reused D2 — issue #54 §9.3). */}
      {editClip && (
        <EditModal
          clip={editClip}
          sections={editSections}
          onClose={() => setEditClip(null)}
          onSubmit={onEditSubmit}
        />
      )}
      {/* Owner-only Delete confirm dialog (reused D2 — issue #54 §9.3 / §9.4). */}
      {deleteFor && (
        <DeleteConfirmDialog
          clip={deleteFor}
          onClose={() => setDeleteFor(null)}
          onConfirm={onDeleteConfirm}
        />
      )}
      {/* Expired-session gate (shared with the owner write paths). */}
      {gateElement}
    </>
  );
}

// ── The app header (VISUAL_IDENTITY §10.1): the profile is NOT a Topic page, so it uses the
// universal Daylight Projector header host="page" — the same full-bleed projector beam all
// non-topic views share, with the sticky, scroll-aware beam → slim-bar collapse + the beam-landing
// page surface. Auth affordance (account menu / "Log in") is present for both signed-in and
// logged-out readers.
function ProfileHeader() {
  return <SiteHeader host="page" auth={<AuthControl variant="home" />} />;
}

// ── §4 the public identity header — public identity ONLY (AC2): username + granted avatar +
// the static "Curator on wiki+" descriptor. NEVER email or any non-public field (the profile is
// built from the public-safe projection — the read never selects email).
function IdentityHeader({
  profile,
  isOwner,
}: {
  profile: PublicContributor;
  isOwner: boolean;
}) {
  const initial = nameInitial(profile.username);
  return (
    <header className="flex items-center gap-4">
      {profile.avatarUrl ? (
        // Granted avatar → decorative (alt=""): the username beside it carries the identity, so
        // the alt must not duplicate it (the non-redundant-alt rule, design §4 / §12).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={profile.avatarUrl}
          alt=""
          className="h-14 w-14 shrink-0 rounded-full border-2 border-hardbox object-cover"
        />
      ) : (
        // No granted avatar → the same gradient-initial fallback the app uses, aria-hidden
        // (decorative; the username is the name). Graceful, no broken image, no layout shift.
        <span
          aria-hidden
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-hardbox bg-gradient-to-br from-brand to-violet text-2xl font-bold text-white"
        >
          {initial}
        </span>
      )}
      <div className="min-w-0">
        {isOwner && (
          // §7.3 quiet honesty cue: this is the public profile everyone sees (the owner just has
          // controls on it). Optional; the section-label reframe is the required owner cue.
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
            Your public profile
          </p>
        )}
        <h1 className="plus-disp truncate text-3xl font-bold text-ink-plus">
          {profile.username}
        </h1>
        <p className="text-sm text-muted">Curator on wiki+</p>
      </div>
    </header>
  );
}

// ── §3.4 not-found (unknown username OR `@prototype`, AC3/AC4). Same body for both — the stub is
// not profiled, not explained (Decision 4): a clear, calm page, never a 500 / blank / stack trace.
function NotFoundBody() {
  return (
    <div className="py-10">
      <h1 className="plus-disp text-2xl font-bold text-ink-plus">No such contributor</h1>
      <p className="mt-2 text-sm text-ink2">
        We couldn&apos;t find a contributor with that username.
      </p>
      <p className="mt-3 text-sm">
        <Link href="/" className="text-link underline">
          Back home
        </Link>
      </p>
    </div>
  );
}

/** The profile couldn't be read: its own headline, and a way to try again without a reload. */
function ReadErrorBody({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="py-10">
      <h1 className="plus-disp mb-2 text-2xl font-bold text-ink-plus">
        Couldn&apos;t load this profile
      </h1>
      <LoadFailure
        message="Something went wrong loading this contributor's curations."
        onRetry={onRetry}
      />
    </div>
  );
}

// ── §3.5 loading skeleton: a header-shaped block + 2 clip-row skeletons, with a polite sr-only
// status so a screen-reader user isn't left silent. NEVER shows "No such contributor" (an
// unresolved-yet read is not a not-found). Static blocks (no shimmer) honor reduced motion simply.
function ProfileSkeleton() {
  return (
    <div>
      <p className="sr-only" role="status" aria-live="polite">
        Loading profile…
      </p>
      <div className="flex items-center gap-4">
        <span aria-hidden className="h-14 w-14 shrink-0 rounded-full bg-hardbox/10" />
        <span aria-hidden className="h-7 w-40 rounded bg-hardbox/10" />
      </div>
      <div className="mt-7 space-y-4">
        {[0, 1].map((i) => (
          <div key={i} aria-hidden className="plus-card p-3">
            <div className="aspect-video w-full bg-hardbox/10" />
            <div className="mt-2 h-3 w-2/3 rounded bg-hardbox/10" />
            <div className="mt-2 h-3 w-1/2 rounded bg-hardbox/10" />
          </div>
        ))}
      </div>
    </div>
  );
}
