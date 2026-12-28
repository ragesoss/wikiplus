"use client";

import { useId } from "react";
import type { Candidate, Clip } from "@/lib/data/types";
import { CurateFields } from "./CurateForm";
import { ModalActionRow } from "./ModalActionRow";
import { ModalHeader } from "./ModalHeader";
import { ModalShell } from "./ModalShell";
import { useCurateSubmit, type SubmitOutcome } from "./useCurateSubmit";
import { useNoteGuard } from "./useNoteGuard";
import { clipFromForm } from "./curate-clip";

// "Curate this clip" modal (design §6.8 + D1). Promotes a candidate into a persisted, curated,
// attributed clip (issue #52 / D1, AC1): assembles a `Clip` from the candidate's media/creator
// fields + the curate form values, requires the CC BY-SA agreement (AC6), and runs the real
// submit lifecycle (pending/success/error/expired — §§5–7). The host (TopicView) owns the write
// + clip-state update + candidate dedup; it supplies `onSubmit`.
export function CurateModal({
  candidate,
  sections,
  onClose,
  onSubmit,
}: {
  candidate: Candidate | null;
  sections: { slug: string; title: string }[];
  onClose: () => void;
  /**
   * Persist the assembled clip (host owns the write + state). Resolves `{ outcome: "added" }`
   * on success, `{ outcome: "expired" }` when the login ran out, or `{ outcome: "limited" }` at the
   * write limit; REJECTS on a generic server error. Only success closes the window.
   */
  onSubmit: (
    clip: Omit<Clip, "id" | "createdAt">,
    agreed: boolean
  ) => Promise<SubmitOutcome>;
}) {
  const titleId = useId();
  const licenseStatementId = useId();
  const submit = useCurateSubmit();
  const { requestClose, formProps, panel } = useNoteGuard({
    unsaved: submit.hasNote && !submit.pending,
    onClose,
  });

  return (
    <ModalShell
      onClose={requestClose}
      labelledBy={titleId}
      className="w-full max-w-lg"
      initialFocusSelector="textarea[name=note]"
    >
      <form
        {...formProps}
        className="plus-card max-h-[90vh] overflow-y-auto"
        onSubmit={(e) => {
          e.preventDefault();
          if (!candidate) return;
          const form = e.currentTarget;
          void submit.run(
            () =>
              onSubmit(clipFromForm(form, candidate, sections), submit.agreed),
            onClose
          );
        }}
      >
        <ModalHeader titleId={titleId} title="Curate this clip" onClose={requestClose} />
        <div className="space-y-4 p-4">
          {candidate && (
            <div className="border-l-4 border-brand bg-surface-2 px-3 py-2">
              <p className="text-[13px] font-bold text-ink-plus">{candidate.caption}</p>
              <p className="text-[11px] text-ink2">
                {candidate.creator.name} · {candidate.platformLabel} —
                auto-suggested, not yet curated
              </p>
            </div>
          )}
          <CurateFields
            sections={sections}
            defaultSection={
              candidate && !candidate.general
                ? candidate.sectionSlug ?? "__general"
                : "__general"
            }
            onPreconditionsChange={submit.setPreconditions}
            licenseStatementId={licenseStatementId}
          />
          <ModalActionRow
            publishIdleLabel="✓ Publish curation"
            publishBusyLabel="Publishing…"
            canPublish={
              submit.hasNote && (!submit.materialNote || submit.agreed)
            }
            pending={submit.pending}
            errorKind={submit.errorKind}
            licenseStatementId={licenseStatementId}
            onCancel={requestClose}
          />
        </div>
      </form>
      {panel}
    </ModalShell>
  );
}
