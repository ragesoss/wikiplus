"use client";

import { useSession } from "next-auth/react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import {
  fullLink,
  isShortShareLink,
  linkProblem,
  parseVideoUrl,
  type ParsedVideo,
} from "@/lib/embed/facade";
import { resolveOEmbedAction, type ResolvedMeta } from "@/lib/embed/oembed";
import type { Clip, Platform } from "@/lib/data/types";
import { whileSaving } from "@/lib/ui/whileSaving";
import { CurateFields } from "./CurateForm";
import { ModalActionRow } from "./ModalActionRow";
import { ModalHeader } from "./ModalHeader";
import { ModalShell } from "./ModalShell";
import { useCurateSubmit, type SubmitOutcome } from "./useCurateSubmit";
import { useNoteGuard } from "./useNoteGuard";
import { clipFromForm, type ClipMediaSource } from "./curate-clip";
import {
  deriveHandle,
  placeholderMediaSource,
  resolvedMediaSource,
} from "./add-media";

const PLATFORM_LABEL: Record<Platform, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  other: "Link",
};

// "Add a video" by-link modal — the add-by-link metadata flow (issue #64, design
// docs/design/add-link-metadata.md; spec docs/specs/add-link-metadata.md AC1–AC10).
//
// The A→B→{C|D|E|F|G} state machine the design specifies:
//   A LINK ENTRY     — url field + "Fetch details"; no preview yet. Pasting a recognized link, or
//                      pressing Enter in the field, does what the button does.
//   B RESOLVING      — fetch in flight (aria-busy + a polite "Fetching video details…").
//   C RESOLVED       — real title→caption, real creator name + outbound link (+ derived handle),
//                      real thumbnail; "Resolved via oEmbed" eyebrow shows HERE ONLY (AC3).
//   D FAILURE        — recognized link, fetch failed: "Couldn't fetch video details" + Try again /
//                      Add anyway / Cancel (blue/neutral, NOT red — distinct from F). No false
//                      "resolved via oEmbed".
//   E PLACEHOLDER    — "Add anyway" accepted: honest non-linked "Creator not resolved" credit (C10).
//   F UNRECOGNIZED   — existing red parse-error validation, UNCHANGED (AC9).
//   G UNSUPPORTED    — placeholder arm: a recognized `other` link skips B→C/D and resolves straight
//                      to the E placeholder + an MVP-limitation line (no Try again). YouTube, TikTok,
//                      and Instagram all resolve through B→{C|D}.
//
// The curate fields + Add row first appear once a media source the curator has SEEN is in hand —
// state C (resolved) or state E/G (accepted placeholder). They then stay through any later lookup, so a
// note already written is kept, and "Add & curate" is available only in C and E/G — AC9's "a recognized
// link must have resolved before submit is enabled". The link a phase was reached with travels in the
// phase: it is the one that gets saved, whatever the field says by then.
// The host (TopicView) owns the write + upsert + state.
// Reached ONLY when signed in (the gate is at the trigger in TopicView).

/** The modal's resolve phase (the state machine above). */
type Phase =
  | { kind: "entry" } // A (also: an unrecognized link sets `linkError` while staying here — F)
  | ({ kind: "resolving" } & LookedUp) // B
  | ({ kind: "resolved"; meta: ResolvedMeta } & LookedUp) // C
  | ({ kind: "failed" } & LookedUp) // D
  | ({ kind: "placeholder"; unsupported: boolean } & LookedUp); // E (Add anyway) / G (`other` unsupported)

/** The link as it was when it was looked up, and what it parsed to. */
interface LookedUp {
  link: string;
  parsed: ParsedVideo;
}

export function AddModal({
  sections,
  topicQid,
  onClose,
  onSubmit,
}: {
  sections: { slug: string; title: string }[];
  /** The page's resolved Wikidata QID — keys the clip's parent topic (AC4). */
  topicQid: string;
  onClose: () => void;
  /**
   * Persist the assembled clip (host owns the write + the upsert-if-new + state). Resolves
   * `{ outcome: "added" }` on success, `{ outcome: "expired" }` when the login ran out, or
   * `{ outcome: "limited" }` at the write limit; REJECTS on a generic server error. Only success closes
   * the window.
   */
  onSubmit: (
    clip: Omit<Clip, "id" | "createdAt">,
    agreed: boolean
  ) => Promise<SubmitOutcome>;
}) {
  const { data: session } = useSession();
  const identityHandle = session?.user?.username;
  const titleId = useId();
  const licenseStatementId = useId();
  const linkErrorId = useId();
  const [link, setLink] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "entry" });
  /** Why the link in the field can't be used, once we have said so. */
  const [linkError, setLinkError] = useState<string | null>(null);
  const submit = useCurateSubmit();
  const { requestClose, formProps, panel } = useNoteGuard({
    unsaved: submit.hasNote && !submit.pending,
    onClose,
  });

  // Once a lookup has ended, the work goes on in the context note (C/E/G; design §5/§7/§12.3), or at "Try
  // again" (D; design §6/§12.3: one-Enter recovery). `moveOn` says that the focus should follow.
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const tryAgainRef = useRef<HTMLButtonElement>(null);
  const moveOn = useRef(false);
  useEffect(() => {
    if (!moveOn.current) return;
    moveOn.current = false;
    (phase.kind === "failed" ? tryAgainRef : noteRef).current?.focus();
  }, [phase]);

  // It follows only for someone who is waiting for that lookup. A curator who has gone on to the note, to
  // another field, or to another link stays there (docs/design/ux-joy-pass.md §7).
  const linkRow = useRef<HTMLDivElement>(null);
  function isWaitingFor(link: string) {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && active.name === "link")
      return fullLink(active.value) === link;
    // The lookup button, or nothing in particular.
    return Boolean(
      linkRow.current?.contains(active) || active?.contains(linkRow.current)
    );
  }

  // `alive` guard: a resolve that returns AFTER the modal is gone (cancelled mid-flight) must not
  // flip state. Bumped each resolve so a stale resolve (e.g. a slow attempt the curator superseded
  // by a re-fetch) is ignored. Mirrors useCurateSubmit's pattern.
  const resolveSeq = useRef(0);

  async function runResolve({ link, parsed }: LookedUp) {
    const seq = ++resolveSeq.current;
    setLinkError(null);
    setPhase({ kind: "resolving", link, parsed });
    // A request that can't be sent (offline, or the server is restarting) ends like a failed lookup.
    const result = await resolveOEmbedAction(parsed.platform, link).catch(
      () => ({ ok: false as const, reason: "failed" as const })
    );
    if (seq !== resolveSeq.current) return; // superseded/cancelled — ignore the late resolve.
    moveOn.current = isWaitingFor(link);
    if (result.ok) {
      setPhase({ kind: "resolved", link, parsed, meta: result.meta });
    } else if (result.reason === "unsupported") {
      // Placeholder arm (state G): a recognized platform we don't fetch (`other`) → honest
      // placeholder + MVP-limitation line, no "Try again".
      setPhase({ kind: "placeholder", link, parsed, unsupported: true });
    } else {
      // A recognized link we tried and couldn't fetch (state D) → Try again / Add anyway / Cancel.
      setPhase({ kind: "failed", link, parsed });
    }
  }

  /** Look a link up, or say why it can't be used. */
  function lookUp(typed: string) {
    const link = fullLink(typed);
    const parsed = parseVideoUrl(link);
    if (!parsed) {
      // Unusable link (state F / AC9): the modal's OWN pre-persistence validation. Persistence
      // is never reached; distinct from the §6 resolution failure (state D).
      resolveSeq.current++; // a lookup still under way is for a link that has been replaced
      setLinkError(linkProblem(link));
      setPhase({ kind: "entry" });
      return;
    }
    void runResolve({ link, parsed });
  }

  // Typing only edits the field: half a link says nothing yet. A pasted or dropped link is whole, so it
  // gets its answer at once: a recognized one is looked up, and a short share link says what to do with it.
  // Anything else waits for the button, since the curator may be about to fix it.
  function onLinkChange(e: ChangeEvent<HTMLInputElement>) {
    const next = e.target.value;
    setLink(next);
    setLinkError(null);
    const { inputType } = e.nativeEvent as InputEvent;
    if (inputType !== "insertFromPaste" && inputType !== "insertFromDrop") return;
    const pasted = fullLink(next);
    if (parseVideoUrl(pasted) || isShortShareLink(pasted)) lookUp(pasted);
  }

  // The media source the curator has SEEN — resolved (C) or the accepted placeholder (E/G). Only
  // these phases render the curate fields + Add row, so `mediaSource()` is only ever called for one
  // of them; `entry` returns null (the form's submit guard also blocks it).
  function mediaSource(): ClipMediaSource | null {
    if (phase.kind === "resolved") {
      return resolvedMediaSource(
        phase.parsed,
        phase.meta,
        PLATFORM_LABEL[phase.parsed.platform],
        topicQid,
        phase.parsed.canonicalUrl ?? phase.link
      );
    }
    if (phase.kind === "placeholder") {
      return placeholderMediaSource(
        phase.parsed,
        PLATFORM_LABEL[phase.parsed.platform],
        topicQid,
        phase.parsed.canonicalUrl ?? phase.link
      );
    }
    return null;
  }

  const resolving = phase.kind === "resolving";
  const hasMedia = phase.kind === "resolved" || phase.kind === "placeholder";
  // The curate surface appears once a media source is in hand (design invariant §2), and stays: it holds
  // the note.
  const [showCurate, setShowCurate] = useState(false);
  if (hasMedia && !showCurate) setShowCurate(true);

  return (
    <ModalShell
      onClose={requestClose}
      labelledBy={titleId}
      className="w-full max-w-lg"
      initialFocusSelector="input[name=link]"
    >
      <form
        {...formProps}
        className="plus-card max-h-[90vh] overflow-y-auto"
        onSubmit={(e) => {
          e.preventDefault();
          const media = mediaSource();
          if (!media) return;
          const form = e.currentTarget;
          void submit.run(
            () => onSubmit(clipFromForm(form, media, sections), submit.agreed),
            onClose,
            // add-by-link extra precondition: a media source the curator has seen is in hand
            // (resolved OR an accepted placeholder) — the extended AC9 precondition.
            true
          );
        }}
      >
        <ModalHeader titleId={titleId} title="Add a video" onClose={requestClose}>
          {identityHandle && (
            <span className="border border-white/60 px-1.5 py-0.5 text-[10px] font-bold">
              signed in as {identityHandle}
            </span>
          )}
        </ModalHeader>

        <div className="space-y-4 p-4">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-violet">
              Paste a YouTube, TikTok, or Instagram Reels link
            </span>
            <div ref={linkRow} className="flex gap-2">
              {/* Not `type="url"`: the browser would then hold up publishing for whatever else is in here. */}
              <input
                name="link"
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={link}
                onChange={onLinkChange}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                  e.preventDefault(); // Enter here means "look this up", never "publish"
                  lookUp(link);
                }}
                aria-invalid={linkError ? true : undefined}
                aria-describedby={linkError ? linkErrorId : undefined}
                placeholder="https://youtu.be/… or https://www.instagram.com/reel/…"
                className="field"
              />
              <button
                type="button"
                onClick={() => lookUp(link)}
                className="shrink-0 border-2 border-hardbox bg-surface-raised px-2.5 py-1 text-[12px] font-bold text-ink-plus hover:shadow-[2px_2px_0_var(--color-hardbox-offset)] aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:shadow-none"
                {...whileSaving(resolving)}
              >
                {resolving ? "Fetching…" : "Fetch details"}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-muted">
              We&apos;ll look up the video&apos;s title, creator, and thumbnail
              from the platform.
            </p>
          </label>

          {/* State F — a link we can't use (AC9): red accred validation alert. */}
          {linkError && (
            <div
              id={linkErrorId}
              role="alert"
              className="border-2 border-accred bg-danger-wash px-3 py-2 text-[12px] font-semibold text-accred"
            >
              {linkError}
            </div>
          )}

          {/* State B — Resolving (design §4): a polite, accessible, reduced-motion-safe panel in
              the SAME container as the preview so the layout doesn't jump when it resolves into C. */}
          {resolving && (
            <div
              role="status"
              aria-live="polite"
              aria-busy="true"
              className="flex items-center gap-3 border-l-4 border-brand bg-surface-2 p-3"
            >
              <span
                aria-hidden
                className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-hardbox border-t-transparent motion-reduce:hidden"
              />
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-ink-plus">
                  Fetching video details…
                </p>
                <p className="truncate text-[11px] text-ink2">{phase.link}</p>
              </div>
            </div>
          )}

          {/* State C — Resolved preview (design §5): real thumbnail + title + outbound creator
              credit mirroring ClipCard; "Resolved via oEmbed" eyebrow renders HERE ONLY (AC3). */}
          {phase.kind === "resolved" && (
            <ResolvedPreview
              meta={phase.meta}
              parsed={phase.parsed}
              platformLabel={PLATFORM_LABEL[phase.parsed.platform]}
            />
          )}

          {/* State D — Resolution failure (design §6, AC4/AC5): blue/neutral (NOT red) notice +
              Try again / Add anyway / Cancel. No "resolved via oEmbed", no fabricated metadata. */}
          {phase.kind === "failed" && (
            <div
              role="alert"
              className="space-y-3 border-2 border-action bg-surface-2 px-3 py-3"
            >
              <div>
                <p className="text-[13px] font-bold text-ink-plus">
                  Couldn&apos;t fetch video details
                </p>
                <p className="mt-1 text-[12px] text-ink2">
                  We recognized the link but couldn&apos;t load its title,
                  creator, or thumbnail right now. Check your connection and try
                  again, or add it with the details unresolved.
                </p>
                <p className="mt-2 truncate text-[11px] text-ink2">
                  {phase.link}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  ref={tryAgainRef}
                  onClick={() => void runResolve(phase)}
                  className="border-2 border-hardbox bg-brand px-3 py-2 text-sm font-bold text-white hover:shadow-[2px_2px_0_var(--color-hardbox-offset)]"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    moveOn.current = true;
                    setPhase({
                      kind: "placeholder",
                      link: phase.link,
                      parsed: phase.parsed,
                      unsupported: false,
                    });
                  }}
                  className="border-2 border-hardbox bg-surface-raised px-3 py-2 text-sm font-bold text-ink-plus hover:shadow-[2px_2px_0_var(--color-hardbox-offset)]"
                >
                  Add anyway
                </button>
                {/* Once the curate fields are there, their own row has the Cancel. */}
                {!showCurate && (
                  <button
                    type="button"
                    onClick={requestClose}
                    className="border-2 border-hardbox bg-surface-raised px-3 py-2 text-sm font-bold text-ink-plus"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          )}

          {/* State E / G — Unresolved placeholder (design §7/§8, AC5/AC6; C10): honest, non-linked
              "Creator not resolved" credit; dashed (un-vouched) container; "Not resolved" eyebrow. */}
          {phase.kind === "placeholder" && (
            <PlaceholderPreview
              platformLabel={PLATFORM_LABEL[phase.parsed.platform]}
              link={phase.link}
              unsupported={phase.unsupported}
            />
          )}

          {showCurate && (
            <>
              <CurateFields
                sections={sections}
                onPreconditionsChange={submit.setPreconditions}
                licenseStatementId={licenseStatementId}
                noteRef={noteRef}
              />

              <ModalActionRow
                publishIdleLabel="＋ Add & curate"
                publishBusyLabel="Adding…"
                canPublish={
                  submit.hasNote &&
                  (!submit.materialNote || submit.agreed) &&
                  hasMedia
                }
                pending={submit.pending}
                errorKind={submit.errorKind}
                licenseStatementId={licenseStatementId}
                onCancel={requestClose}
              />
            </>
          )}
        </div>
      </form>
      {panel}
    </ModalShell>
  );
}

/**
 * State C resolved preview (design §5). Mirrors ClipCard's credit anatomy so the curator previews
 * what the reader will see: a real thumbnail (with a gradient fallback if it 404s — a missing
 * thumbnail is NOT a resolution failure), the platform pill, the "Resolved via oEmbed" eyebrow
 * (HERE ONLY — AC3), the real title (clamped), and the outbound creator credit (name + handle ·
 * platform, name-only when no handle is available — C10). The handle follows the D1 precedence
 * (share-URL handle, else author-name derivation, else omitted), matching `resolvedMediaSource`.
 */
function ResolvedPreview({
  meta,
  parsed,
  platformLabel,
}: {
  meta: ResolvedMeta;
  parsed: ParsedVideo;
  platformLabel: string;
}) {
  const [thumbBroken, setThumbBroken] = useState(false);
  const thumb = meta.thumbnailUrl ?? parsed.thumbnailUrl;
  // Handle precedence (D1) — the SAME rule `resolvedMediaSource` uses, so the previewed `@handle`
  // matches the persisted one: the share-URL handle (TikTok), else the author-name derivation, else
  // name-only.
  const handle = parsed.creatorHandle ?? deriveHandle(meta.authorName);
  return (
    <>
      {/* Polite success announcement (design §5 a11y / copy #8). */}
      <p role="status" aria-live="polite" className="sr-only">
        Video details resolved: {meta.title} by {meta.authorName}.
      </p>
      <div className="flex gap-3 border-l-4 border-brand bg-surface-2 p-3">
        {thumb && !thumbBroken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumb}
            alt=""
            onError={() => setThumbBroken(true)}
            className="h-16 w-24 shrink-0 border-2 border-hardbox object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="candthumb relative block h-16 w-24 shrink-0 border-2 border-hardbox bg-gradient-to-br from-brand to-violet"
          />
        )}
        <div className="min-w-0">
          <span className="inline-block bg-ink px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            {platformLabel}
          </span>
          <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-violet">
            {platformLabel === PLATFORM_LABEL.instagram
              ? "Resolved via Instagram"
              : "Resolved via oEmbed"}
          </p>
          <p className="line-clamp-2 text-[13px] font-bold text-ink-plus">
            {meta.title}
          </p>
          {/* Creator credit mirroring ClipCard (CURATION §5.2 / C10): outbound author_url link,
              name + "{handle} · {platform}" (name-only when no handle derives). */}
          {meta.authorUrl ? (
            <a
              href={meta.authorUrl}
              target="_blank"
              rel="noopener"
              className="mt-1 block min-w-0"
            >
              <span className="block truncate text-[12px] font-bold text-ink-plus">
                {meta.authorName}
              </span>
              <span className="block truncate text-[11px] text-muted">
                {handle ? `${handle} · ${platformLabel}` : platformLabel}
              </span>
            </a>
          ) : (
            <span className="mt-1 block min-w-0">
              <span className="block truncate text-[12px] font-bold text-ink-plus">
                {meta.authorName}
              </span>
              <span className="block truncate text-[11px] text-muted">
                {handle ? `${handle} · ${platformLabel}` : platformLabel}
              </span>
            </span>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * State E / G placeholder preview (design §7/§8; C10). Dashed (un-vouched) container; a "Not
 * resolved" eyebrow (text, not color); an "Unresolved {Platform} clip" caption; a NON-LINKED
 * "Creator not resolved" credit (no avatar, no @handle, no outbound link — honest stand-in); the
 * pasted link kept visible; a reassurance line; and (state G only) the MVP-limitation line.
 */
function PlaceholderPreview({
  platformLabel,
  link,
  unsupported,
}: {
  platformLabel: string;
  link: string;
  unsupported: boolean;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="border-2 border-dashed border-hardbox/30 bg-surface-2 p-3"
    >
      <span className="inline-block bg-ink px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
        {platformLabel}
      </span>
      <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-ink2">
        Not resolved
      </p>
      <p className="text-[13px] font-bold text-ink-plus">
        Unresolved {platformLabel} clip
      </p>
      {/* Non-linked placeholder credit (C10) — the credit analogue of "seed clip · no curator". */}
      <p className="mt-1 text-[12px] font-bold text-ink-plus">Creator not resolved</p>
      <p className="text-[11px] text-ink2">{platformLabel}</p>
      <p className="mt-1 truncate text-[11px] text-ink2">{link}</p>
      {unsupported && (
        <p className="mt-2 text-[12px] text-ink2">
          We don&apos;t fetch {platformLabel} video details yet — you can still
          add and curate this clip.
        </p>
      )}
      <p className="mt-1 text-[12px] text-ink2">
        You can still add and curate this clip — the video plays, but its title
        and creator weren&apos;t fetched.
      </p>
    </div>
  );
}
