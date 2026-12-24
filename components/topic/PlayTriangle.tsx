// The play sign, in the text color. It is drawn, not made of borders: high-contrast mode paints every
// border, so a triangle made of borders shows as a square there, which reads as "stop".
export function PlayTriangle({ className }: { className: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 11 14"
      preserveAspectRatio="none"
      fill="currentColor"
      className={className}
    >
      <path d="M0 0L11 7L0 14Z" />
    </svg>
  );
}
