"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LoginPromptPanel } from "@/components/auth/LoginPrompt";
import { SessionEndedNotice } from "@/components/auth/SessionEndedNotice";
import { SiteFooter } from "@/components/chrome/SiteFooter";
import { MAIN_CONTENT_ID } from "@/components/chrome/SkipLink";
import { AuthControl } from "@/components/auth/AuthControl";
import { SiteHeader } from "@/components/header/SiteHeader";
import { store } from "@/lib/data";
import { AUTH_COPY } from "@/lib/auth/microcopy";
import { isAuthRequired, isRateLimited } from "@/lib/auth/auth-error";
import {
  ACCURACY_LABEL,
  ACCURACY_ORDER,
  STANCE_LABEL,
  STANCE_ORDER,
} from "@/lib/curation/labels";
import type { AccuracyFlag, Stance } from "@/lib/data/types";
import { fullLink, linkProblem, parseVideoUrl } from "@/lib/embed/facade";
import { useDraft } from "@/lib/ui/useDraft";
import { useLeaveWarning } from "@/lib/ui/useLeaveWarning";
import { useReadingHeight } from "@/lib/ui/useReadingPlace";
import { whileSaving } from "@/lib/ui/whileSaving";
import { defaultOrientation } from "@/components/topic/add-media";
import { qidToTitle } from "@/lib/wiki/article";
import { topicHref } from "@/lib/wiki/topicRoute";

// Closed CURATION enums (docs/CURATION_STANDARD.md §2/§3). The Topic Page v1 build
// is the full curation UX; this lightweight form remains for the prototype's
// existing add path.
const STANCES: Stance[] = STANCE_ORDER;
const ACCURACY: AccuracyFlag[] = ACCURACY_ORDER;

interface ClipForm {
  qid: string;
  videoUrl: string;
  handle: string;
  contextNote: string;
  stance: Stance;
  accuracyFlag: AccuracyFlag;
}
const EMPTY_FORM: ClipForm = {
  qid: "",
  videoUrl: "",
  handle: "",
  contextNote: "",
  stance: "explainer",
  accuracyFlag: "accurate",
};

// The page's reading column, shared by every state so nothing shifts between them.
const MAIN_CLASS = "mx-auto max-w-xl px-4 py-8";

// The site's two button styles (docs/VISUAL_IDENTITY.md): the filled primary and the white secondary.
const PRIMARY_BUTTON =
  "inline-flex min-h-[48px] items-center gap-2 border-2 border-hardbox bg-brand px-5 py-2.5 text-base font-bold text-white shadow-[4px_4px_0_var(--color-hardbox-offset)] transition hover:translate-x-1 hover:translate-y-1 hover:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hardbox aria-disabled:cursor-not-allowed aria-disabled:opacity-70";
const SECONDARY_BUTTON =
  "inline-flex min-h-[48px] items-center border-2 border-hardbox bg-surface-raised px-5 py-2.5 text-base font-bold text-ink-plus shadow-[4px_4px_0_var(--color-hardbox-offset)] transition hover:translate-x-1 hover:translate-y-1 hover:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-hardbox";

// Header for the /contribute route. Uses the universal Daylight Projector header (VISUAL_IDENTITY
// §10.1), host="page": the same full-bleed projector beam all app views share, with the sticky,
// scroll-aware beam → slim-bar collapse + the beam-landing page surface every content page gets.
function ContributeHeader() {
  return <SiteHeader host="page" auth={<AuthControl variant="home" />} />;
}

export default function ContributePage() {
  useReadingHeight(true);
  const { data: session, status } = useSession();
  const [form, setForm] = useState(EMPTY_FORM);
  const { qid, videoUrl, handle, contextNote, stance, accuracyFlag } = form;
  const update = (change: Partial<ClipForm>) =>
    setForm((prev) => ({ ...prev, ...change }));
  const videoRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  // The server refused the save for a reason that is no failure: the login had run out, or this person
  // is over the write limit. Each has its own calm words, apart from the red slot `error` fills.
  const [refused, setRefused] = useState<"expired" | "limited" | null>(null);
  // The saved topic's article title — set only after the server confirms; it is the success view.
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  const savedHeadingRef = useRef<HTMLHeadingElement>(null);
  // Async-write state (design §"async write — awaited"). The add is now a server round-trip
  // that can be PENDING and can FAIL — localStorage could be neither. The write is AWAITED
  // (never optimistic): success shows only after the server confirms; on failure every typed
  // field is preserved and the submit button is the retry (no silent loss of the note). The button
  // keeps the focus throughout (`whileSaving`), so a keyboard user can press it again right away.
  const [submitting, setSubmitting] = useState(false);
  const [announce, setAnnounce] = useState("");
  // OAuth-return error (design §4): en.wikipedia.org / Auth.js can bounce back with
  // ?error=… (cancelled or provider failure). Map it to the honest, non-blocking notice
  // shown above the login gate's "Log in with Wikipedia" Try-again button.
  const [oauthError, setOauthError] = useState<string | null>(null);
  // The URL to return to after login, preserving ?qid= so the form lands prefilled (§2a).
  // Built from the live location on the client (this page is a client component).
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const p = params.get("qid");
    if (p) update({ qid: p });
    setCallbackUrl(`${window.location.pathname}${window.location.search}`);
    const err = params.get("error");
    if (err) {
      setOauthError(
        err === "AccessDenied"
          ? AUTH_COPY.errors.cancelled
          : AUTH_COPY.errors.provider,
      );
    }
  }, []);

  const holdsNote = contextNote.trim() !== "" && !savedTitle;
  useLeaveWarning(holdsNote && !submitting);
  // Kept per person and per address: the page is reached with a topic's ID filled in, too.
  const contributorId = session?.user?.contributorId;
  useDraft(
    contributorId !== undefined && callbackUrl
      ? `wikiplus.clip-draft.${contributorId}.${callbackUrl}`
      : null,
    holdsNote ? form : null,
    (kept) => setForm({ ...EMPTY_FORM, ...kept }),
  );
  // Once a note has been started, the form stays even if the login runs out and the note is cleared.
  const [started, setStarted] = useState(false);
  if (holdsNote && !started) setStarted(true);
  // Logged in again, in this tab or another: the login notice has done its job.
  useEffect(() => {
    if (status === "authenticated") setRefused(null);
  }, [status]);

  // The form (and the button that had focus) is replaced by the success view, and "Add another" brings the
  // form back. The focus goes along, so a keyboard or screen-reader user never lands on <body>: to the
  // success heading, and then to the video field, since the topic is already filled in.
  const wasSaved = useRef(false);
  useEffect(() => {
    if (savedTitle) savedHeadingRef.current?.focus();
    else if (wasSaved.current) videoRef.current?.focus();
    wasSaved.current = savedTitle !== null;
  }, [savedTitle]);

  // Same topic, fresh video: the ID stays, because the next clip is often for the same article.
  function addAnother() {
    setForm({ ...EMPTY_FORM, qid });
    setStarted(false);
    setAnnounce("");
    setSavedTitle(null);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return; // guard against a double-submit firing two addClips
    setError(null);
    setRefused(null);
    // Client-side validation stays SYNCHRONOUS, BEFORE the round-trip (design parity).
    const id = qid.trim().toUpperCase();
    if (!/^Q\d+$/.test(id))
      return setError("A topic Wikidata QID is required (e.g. Q146).");
    const link = fullLink(videoUrl);
    const parsed = parseVideoUrl(link);
    if (!parsed) return setError(linkProblem(link));
    if (!contextNote.trim())
      return setError("A context note is the point — please add one.");

    const platformLabel =
      parsed.platform === "youtube"
        ? "YouTube"
        : parsed.platform === "tiktok"
          ? "TikTok"
          : parsed.platform === "instagram"
            ? "Instagram"
            : "Video";

    setSubmitting(true);
    setAnnounce("Adding clip…");
    // Look up the article's real title first. The topic is saved under it, and saving overwrites the
    // title a topic already has, so an ID must never stand in for one.
    let title: string | null = null;
    try {
      title = await qidToTitle(id);
    } catch {
      fail(
        "Couldn't reach Wikipedia to look up that topic — please try again.",
      );
      return;
    }
    if (!title) {
      fail("No Wikipedia article matches that QID — check it and try again.");
      return;
    }
    try {
      await store.upsertTopic({ qid: id, title });
      await store.addClip({
        topicQid: id,
        platform: parsed.platform,
        platformLabel,
        orientation: defaultOrientation(parsed.platform),
        watchUrl: parsed.canonicalUrl ?? link,
        embedUrl: parsed.embedUrl,
        thumbnailUrl: parsed.thumbnailUrl,
        caption: contextNote.trim().slice(0, 80),
        creator: {
          // Left empty, the credit says so. It must never read like a real person (CURATION §5.5).
          handle: handle.trim(),
          name: handle.trim() || "Creator not resolved",
          platform: parsed.platform,
        },
        contextNote: contextNote.trim(),
        stance,
        accuracyFlag,
        general: true,
      });
      setAnnounce("Clip added.");
      setSavedTitle(title); // success view — only AFTER the server confirms (awaited)
    } catch (err) {
      // The "Clip added." success is never shown after a failed write (no false success, no silent
      // loss). A session that expired between render and submit is rejected at the auth-gated boundary
      // (issue C, AC7): trying again can't help, so the notice offers the login instead.
      if (isAuthRequired(err)) refuse("expired");
      else if (isRateLimited(err)) refuse("limited");
      else fail("Couldn't save your clip — please try again.");
      return;
    }
    setSubmitting(false);
  }

  // One failed save, whatever the reason: keep every typed field, and show an honest error in the same
  // red slot validation uses.
  function fail(message: string) {
    setError(message);
    setAnnounce(message);
    setSubmitting(false);
  }

  // The same promise for a refused save. The login notice takes the focus itself, since the way forward
  // is a link inside it. After the write limit the way forward is the submit button, which still has it.
  function refuse(reason: "expired" | "limited") {
    setRefused(reason);
    setAnnounce(reason === "limited" ? AUTH_COPY.rateLimit.notice : "");
    setSubmitting(false);
  }

  if (savedTitle) {
    return (
      <>
        <ContributeHeader />
        <main id={MAIN_CONTENT_ID} tabIndex={-1} className={MAIN_CLASS}>
          <h1
            ref={savedHeadingRef}
            tabIndex={-1}
            className="text-2xl font-semibold text-ink-plus"
          >
            Clip added.
          </h1>
          <p className="mt-2 text-sm text-ink2">
            Your video and note are now on the {savedTitle} topic.
          </p>
          <div className="mt-6 flex flex-wrap gap-4">
            <Link href={topicHref(savedTitle)} className={PRIMARY_BUTTON}>
              View the topic <span aria-hidden>→</span>
            </Link>
            <button
              type="button"
              onClick={addAnother}
              className={SECONDARY_BUTTON}
            >
              Add another
            </button>
            <Link href="/recent" className={SECONDARY_BUTTON}>
              See recent curations
            </Link>
          </div>
        </main>
        <SiteFooter containerClassName="mx-auto max-w-xl px-4" />
      </>
    );
  }

  // ── Logged-out gate (AC10 / design §2a). Do NOT render the form fields to a logged-out
  // user (an unusable form is the dead-end / false-affordance D7 forbids); show the login
  // gate panel instead, keeping the "Add a clip" heading and preserving ?qid= via callbackUrl.
  // While the session is still resolving, hold a neutral placeholder to avoid a form↔gate flash.
  // A form that has held a note is the exception: a login that runs out must not take it away.
  if (status !== "authenticated" && !started) {
    return (
      <>
        <ContributeHeader />
        <main
          id={MAIN_CONTENT_ID}
          tabIndex={-1}
          className={`${MAIN_CLASS} space-y-5`}
        >
          <h1 className="text-2xl font-semibold text-ink-plus">
            {AUTH_COPY.contributeGateHeading}
          </h1>
          {status === "loading" ? (
            <div
              aria-hidden
              className="h-40 w-full animate-pulse rounded-xl border-2 border-hardbox/10 bg-hardbox/5"
            />
          ) : (
            <LoginPromptPanel
              title={AUTH_COPY.gates.contribute.title}
              body={AUTH_COPY.gates.contribute.body}
              callbackUrl={callbackUrl ?? "/contribute"}
              secondaryHref="/"
              secondaryLabel={AUTH_COPY.gates.contribute.secondaryLabel}
              error={oauthError}
            />
          )}
        </main>
        <SiteFooter containerClassName="mx-auto max-w-xl px-4" />
      </>
    );
  }

  return (
    <>
      <ContributeHeader />
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className={MAIN_CLASS}>
        <h1 className="text-2xl font-semibold text-ink-plus">Add a clip</h1>
        {/* This form asks for a Wikidata ID; a topic page already knows its own. Point there first. */}
        <p className="mt-2 text-sm leading-relaxed text-ink2">
          The easiest way to add a video is from its topic page.{" "}
          <Link href="/" className="text-link underline">
            Find a topic
          </Link>{" "}
          and choose <span className="whitespace-nowrap">＋ Add video</span>.
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-5">
          <Field label="Topic Wikidata QID">
            <input
              value={qid}
              onChange={(e) => update({ qid: e.target.value })}
              placeholder="Q146"
              className="input"
            />
          </Field>

          <Field label="Video URL">
            <input
              ref={videoRef}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={videoUrl}
              onChange={(e) => update({ videoUrl: e.target.value })}
              placeholder="https://www.youtube.com/watch?v=…"
              className="input"
            />
          </Field>

          <Field label="Creator handle">
            <input
              value={handle}
              onChange={(e) => update({ handle: e.target.value })}
              placeholder="@creator"
              className="input"
            />
          </Field>

          <Field label="Context note — what's fact vs. the creator's opinion">
            <textarea
              value={contextNote}
              onChange={(e) => update({ contextNote: e.target.value })}
              rows={4}
              className="input"
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Stance">
              <select
                value={stance}
                onChange={(e) => update({ stance: e.target.value as Stance })}
                className="input"
              >
                {STANCES.map((s) => (
                  <option key={s} value={s}>
                    {STANCE_LABEL[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Accuracy">
              <select
                value={accuracyFlag}
                onChange={(e) =>
                  update({ accuracyFlag: e.target.value as AccuracyFlag })
                }
                className="input"
              >
                {ACCURACY.map((a) => (
                  <option key={a} value={a}>
                    {ACCURACY_LABEL[a]}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {(refused === "expired" || status === "unauthenticated") && (
            <SessionEndedNotice takeFocus={refused === "expired"} />
          )}
          {refused === "limited" && (
            <p className="border-2 border-brand bg-surface-2 px-3 py-2 text-sm font-semibold text-ink-plus">
              {AUTH_COPY.rateLimit.notice}
            </p>
          )}
          {error && (
            <p className="border-2 border-accred bg-danger-wash px-3 py-2 text-sm font-semibold text-accred">
              {error}
            </p>
          )}

          {/* Polite live region (design a11y): announces the awaited write's pending→result
          transition for AT, mirroring what the sighted user sees on the button + success
          view. Reuses the project's polite-region pattern (not assertive). */}
          <p className="sr-only" role="status" aria-live="polite">
            {announce}
          </p>

          <button
            type="submit"
            aria-busy={submitting}
            className={PRIMARY_BUTTON}
            {...whileSaving(submitting)}
          >
            {submitting ? "Adding…" : "Add clip"}
          </button>
        </form>
      </main>
      <SiteFooter containerClassName="mx-auto max-w-xl px-4" />
    </>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-sm font-medium text-ink-plus">{label}</span>
      {children}
    </label>
  );
}
