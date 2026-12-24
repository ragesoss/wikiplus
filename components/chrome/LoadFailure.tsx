// LoadFailure — one failed read, said plainly, with the way to try it again right beside it
// (docs/design/ux-joy-pass.md §4.7). For a PART of a page: the rest of the page stays as it is, so a
// reader never has to reload to recover. The caller keeps the button's work to that one read.
export function LoadFailure({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p role="status" className="text-sm text-ink2">
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-[44px] items-center border-2 border-hardbox bg-surface-raised px-4 py-2 text-sm font-bold text-ink-plus hover:shadow-[2px_2px_0_var(--color-hardbox-offset)]"
      >
        Try again
      </button>
    </div>
  );
}
