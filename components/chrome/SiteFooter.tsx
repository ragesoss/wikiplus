import Link from "next/link";
import { FooterSkinToggle } from "./FooterSkinToggle";

// ── SiteFooter (issue #66, design §4.3 / §2.2; docs/design/ux-joy-pass.md §3.3). ──────────────
// The slim shared footer: the way onward from the bottom of a page, and the PRIMARY persistent,
// signed-out-reachable link home for the data notice (AC2). It sits at the bottom of the
// constrained-container routes (home / contribute / contributor profile / about) and is deliberately
// spare — a prototype, not a marketing footer: the recent-curations feed, How it works, the data
// notice, and the small skin toggle (the canonical home for the light ↔ zine-dark control — see
// FooterSkinToggle for the a11y contract).
//
// Visual (Indigo Press, quiet): a `border-t border-hardbox/10` hairline and `text-sm` links in the
// standard link affordance (`text-link` + hover/focus underline + the focus-visible ring) — never
// gold, never color alone (AC11). The row wraps on phones, and every item shares the toggle's 44px
// height so neighbours line up and taps don't collide.
// It sits in normal document flow at the end of the page (NOT position:fixed — a sticky footer
// would fight the vertical-first scroll). Rendered as a <footer> (contentinfo) landmark so AT
// users can jump to it.
//
// `containerClassName` lets each route align the footer to its own reading column.
const FOOTER_LINKS = [
  { href: "/recent", label: "Recent curations" },
  { href: "/about", label: "How it works" },
  { href: "/about/data", label: "About your data" },
];

export function SiteFooter({
  containerClassName = "mx-auto max-w-5xl px-4",
}: {
  containerClassName?: string;
}) {
  return (
    <footer className="border-t border-hardbox/10">
      <div
        className={`${containerClassName} flex flex-wrap items-center gap-x-5 py-5`}
      >
        {FOOTER_LINKS.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className="inline-flex min-h-[44px] items-center text-sm text-link hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-2"
          >
            {label}
          </Link>
        ))}
        {/* The skin toggle — a client island in this server component. Text + icon in the footer's
            quiet affordance language (no hardbox chip border), inline with the links. */}
        <FooterSkinToggle />
      </div>
    </footer>
  );
}
