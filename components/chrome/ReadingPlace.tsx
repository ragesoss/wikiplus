"use client";

import { useReadingHeight } from "@/lib/ui/useReadingPlace";

/** `useReadingHeight` for a page that is rendered on the server. */
export function ReadingPlace() {
  useReadingHeight(true);
  return null;
}
