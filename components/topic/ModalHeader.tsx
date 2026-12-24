import type { ReactNode } from "react";

/** The title bar every window shares: its name, anything that belongs beside it, and the ✕. */
export function ModalHeader({
  titleId,
  title,
  onClose,
  children,
}: {
  /** The heading's id, for the window's `labelledBy`. */
  titleId: string;
  title: string;
  onClose: () => void;
  /** Give it `min-w-0 truncate`: it makes room for the name and the ✕. */
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b-2 border-hardbox bg-brand pl-3 text-white">
      <h2 id={titleId} className="plus-disp py-2 text-lg font-bold">
        {title}
      </h2>
      <div className="flex min-w-11 flex-1 items-center justify-end gap-1">
        {children}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cancel"
          className="focus-inside grid h-11 w-11 shrink-0 place-items-center text-lg font-bold"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
