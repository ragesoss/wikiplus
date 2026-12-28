// SkipLink — the first Tab stop on every page (docs/design/ux-joy-pass.md §3.2). It lets a keyboard
// or screen-reader user step over the header straight to the page's <main id="main-content">.
//
// A plain in-page anchor, so it works before hydration and without JavaScript. Every route's <main>
// carries `id="main-content"` + `tabIndex={-1}` so focus really lands there (a bare fragment jump only
// moves the scroll position in some browsers). It is off-screen until focused (.skip-link, globals.css).
export const MAIN_CONTENT_ID = "main-content";

/** For a "Try again" that gives way to a loading state: the focus goes to the page's main content. */
export const focusMainContent = () =>
  document.getElementById(MAIN_CONTENT_ID)?.focus({ preventScroll: true });

export function SkipLink() {
  return (
    <a href={`#${MAIN_CONTENT_ID}`} className="skip-link">
      Skip to content
    </a>
  );
}
