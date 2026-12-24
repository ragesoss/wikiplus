// What the reader is using right now, on every browser.
//
// Safari doesn't focus a button that is clicked or tapped. It focuses what the button sits in, or nothing. So
// `document.activeElement` alone can't say which control opened a window or a player, and closing it would
// send a screen reader to the top of the page.

let pressed: Element | null = null;

if (typeof document !== "undefined") {
  document.addEventListener(
    "click",
    (e) => {
      pressed =
        e.target instanceof Element
          ? e.target.closest("button, a[href]")
          : null;
    },
    true,
  );
}

/**
 * The control with the focus, or the one that was pressed last inside whatever has it. It is the page's
 * `<body>` while no control is in use.
 */
export function controlInUse(): HTMLElement {
  const active = document.activeElement ?? document.body;
  return (
    pressed && active.contains(pressed) ? pressed : active
  ) as HTMLElement;
}

/** Whether the browser has dropped the focus: the control that had it may have left the page. */
export const focusIsNowhere = () =>
  !document.activeElement || document.activeElement === document.body;
