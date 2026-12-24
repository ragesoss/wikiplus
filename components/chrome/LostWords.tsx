"use client";

import { StatusMessage } from "@/components/topic/StatusMessage";
import { closeLoss, useHasHost, useLosses } from "@/lib/ui/lostWords";
import { focusMainContent } from "./SkipLink";

/**
 * On a page without a status message of its own: says that a note is lost, when its save failed after the reader
 * had come here (docs/TOPIC_PAGE_DESIGN.md, "Status message").
 */
export function LostWords() {
  const lost = useLosses().at(-1) ?? null;
  if (useHasHost()) return null;
  return (
    <StatusMessage
      isStandIn
      message={lost}
      onClose={() => lost && closeLoss(lost)}
      onFocusLost={focusMainContent}
    />
  );
}
