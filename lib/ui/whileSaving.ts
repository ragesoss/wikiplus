import type { MouseEvent } from "react";

/**
 * Props for a button while its save is under way: pressing it again does nothing, and it keeps the keyboard
 * focus. `disabled` would drop the focus to the top of the page. Spread them after the button's `onClick`.
 *
 * On a submit button they also stop Enter in a field from sending the form a second time, because a browser
 * submits a form by clicking that button.
 */
export const whileSaving = (saving: boolean) =>
  saving
    ? {
        "aria-disabled": true as const,
        onClick: (e: MouseEvent) => e.preventDefault(),
      }
    : {};
