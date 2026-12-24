"use client";

import { StatusMessage } from "@/components/topic/StatusMessage";
import {
  closeAppMessage,
  useAppMessages,
  useHasHost,
} from "@/lib/ui/appMessages";
import { focusMainContent } from "./SkipLink";

/**
 * On a page without a status message of its own: shows the ones that belong to the app
 * (docs/TOPIC_PAGE_DESIGN.md, "Status message").
 */
export function AppMessage() {
  const message = useAppMessages().at(-1) ?? null;
  if (useHasHost()) return null;
  return (
    <StatusMessage
      isStandIn
      message={message}
      onClose={() => message && closeAppMessage(message)}
      onFocusLost={focusMainContent}
    />
  );
}
