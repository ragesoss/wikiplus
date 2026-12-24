// LoadFailure — one failed read, said plainly, with the way to try it again right beside it
// (docs/design/ux-joy-pass.md §4.7). For a PART of a page: the rest of the page stays as it is, so a
// reader never has to reload to recover. The caller keeps the button's work to that one read.
//
// A caller that shows its own loading state removes this and moves focus itself. One that doesn't passes
// `retrying`: the button then stays where it is, dimmed and still focused, and pressing it again does nothing.
export function LoadFailure({
  message,
  retrying = null,
  onRetry,
}: {
  message: string;
  /** What to say while it is trying again. Null when it isn't. */
  retrying?: string | null;
  onRetry: () => void;
}) {
  const busy = retrying !== null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p role="status" className="text-sm text-ink2">
        {retrying ?? message}
      </p>
      <button
        type="button"
        onClick={busy ? undefined : onRetry}
        aria-disabled={busy}
        className="inline-flex min-h-[44px] items-center border-2 border-hardbox bg-surface-raised px-4 py-2 text-sm font-bold text-ink-plus hover:shadow-[2px_2px_0_var(--color-hardbox-offset)] aria-disabled:cursor-default aria-disabled:opacity-60 aria-disabled:hover:shadow-none"
      >
        Try again
      </button>
    </div>
  );
}
