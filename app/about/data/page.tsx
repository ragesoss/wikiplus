import type { Metadata } from "next";
import Link from "next/link";
import { AuthControl } from "@/components/auth/AuthControl";
import { ReadingPlace } from "@/components/chrome/ReadingPlace";
import { SiteFooter } from "@/components/chrome/SiteFooter";
import { MAIN_CONTENT_ID } from "@/components/chrome/SkipLink";
import { SiteHeader } from "@/components/header/SiteHeader";

// ── /about/data — the persistent data notice (issue #66, design §2.1 / §4). ───────────────
// The canonical, anonymous-reachable surface for "what wiki+ stores about you" (AC2): a stable,
// directly-linkable, shareable URL the gate disclosure, the footer, and the account menu all point
// to. It is DESCRIPTIVE — it changes nothing about what is stored; it makes the as-built behavior
// legible and honest (the inventory in docs/specs/privacy-notice.md, turned to plain language).
//
// STATIC by construction (design §4.5): a server-rendered content-only page with NO store call, NO
// session dependency, NO data fetch — so it has no loading / empty / error states and ALWAYS
// renders. (A data notice that could fail to load would undermine the trust it exists to build.)
//
// Copy is VERBATIM from design §4.2; it is not paraphrased here. Layout (design §5.1): a single
// centered max-w-[640px] reading column, one <h1>, four sequential <h2>s, the
// closing line, and a "Back to wiki+" link to /. The shared SiteHeader (home link + auth state) so
// a cold-arriving shared link can get home; the SiteFooter at the bottom for consistency.
//
// The page calls itself the whole picture: whatever else gets stored about a person, on the server or in
// the browser, is named here too, and so is every other site the browser asks for something.
// e2e/about-data.spec.ts notices what is new in the browser.

export const metadata: Metadata = {
  title: "About your data",
};

export default function AboutDataPage() {
  return (
    <>
      <ReadingPlace />
      <SiteHeader host="page" auth={<AuthControl variant="home" />} />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="mx-auto max-w-[640px] px-4 py-8"
      >
        <h1 className="text-2xl font-semibold text-ink-plus sm:text-3xl">About your data</h1>

        <p className="mt-4 text-[0.95rem] leading-relaxed text-ink2">
          wiki+ is a prototype — a curation layer that sits alongside Wikipedia. This page
          plainly describes what the prototype stores about you and what it doesn&apos;t. It is{" "}
          <strong className="font-semibold text-ink-plus">not</strong> a legal privacy policy or terms
          of service, and it doesn&apos;t offer data-export or account-deletion requests; if wiki+
          grows into a full service, a proper privacy policy will come with it.
        </p>

        <h2 className="mt-8 text-lg font-semibold text-ink-plus sm:text-xl">
          Reading needs no account
        </h2>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-ink2">
          You can browse topics, read the Wikipedia articles, search, and watch the curated videos{" "}
          <strong className="font-semibold text-ink-plus">without logging in</strong>. Reading stores no
          identity about you and sets no login cookie.
        </p>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-ink2">
          Your browser gets articles and search results straight from Wikipedia and its sister sites,
          and videos, their pictures, and suggested videos straight from YouTube, TikTok, or Instagram.
          As with any site you visit, they see your IP address and what you open or search for.
        </p>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-ink2">
          As web servers usually do, ours writes a log of the pages it sends. For each, that includes the
          address of the page, the time, your IP address, and which browser you use.
        </p>

        <h2 className="mt-8 text-lg font-semibold text-ink-plus sm:text-xl">
          What stays in your browser
        </h2>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-ink2">
          Logged in or not, your own browser keeps a few things for wiki+:
        </p>
        <ul className="mt-3 list-disc space-y-3 pl-6 text-[0.95rem] leading-relaxed text-ink2">
          <li>
            <strong className="font-semibold text-ink-plus">What you were doing</strong> — such as your
            place on a page, or a clip you haven&apos;t added yet. It goes when you close the tab.
          </li>
          <li>
            <strong className="font-semibold text-ink-plus">Suggested videos</strong> — the ones found for
            each topic you open, so they aren&apos;t looked up every time. They stay until you clear your
            browser&apos;s data for this site.
          </li>
          <li>
            <strong className="font-semibold text-ink-plus">Your choice of light or dark</strong> — for a
            year.
          </li>
          <li>
            <strong className="font-semibold text-ink-plus">Cookies from the login software</strong> — they
            are set even if you never log in, and they don&apos;t say who you are. They go when you close
            the browser.
          </li>
        </ul>

        <h2 className="mt-8 text-lg font-semibold text-ink-plus sm:text-xl">
          What logging in and contributing stores
        </h2>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-ink2">
          You only log in when you want to{" "}
          <strong className="font-semibold text-ink-plus">contribute</strong> — add a clip, write a
          context note, upvote, or rule a suggestion out — or to keep a{" "}
          <strong className="font-semibold text-ink-plus">watchlist</strong> of topics. Logging in uses
          your <strong className="font-semibold text-ink-plus">Wikimedia account</strong> (the same one
          you use to edit Wikipedia); wiki+ never sees or stores a password. When you log in and do any
          of this, wiki+ stores:
        </p>
        <ul className="mt-3 list-disc space-y-3 pl-6 text-[0.95rem] leading-relaxed text-ink2">
          <li>
            <strong className="font-semibold text-ink-plus">A link to your Wikimedia account</strong> — a
            stable account identifier and the profile details Wikimedia shares (your username, and
            your name, email, and avatar if you&apos;ve made them available), so we can recognize you
            on your next visit and credit your work.
          </li>
          <li>
            <strong className="font-semibold text-ink-plus">A session cookie</strong> — a signed cookie
            in your browser that keeps you logged in. There is no server-side session record;
            signing out clears it.
          </li>
          <li>
            <strong className="font-semibold text-ink-plus">Your curation contributions</strong> — the
            clips and context notes you publish, the curation actions you take (such as upvotes and
            ruled-out suggestions), the time of each, and any reviewer role you may be granted. Your
            published clips and notes are credited to your username.
          </li>
          <li>
            <strong className="font-semibold text-ink-plus">
              Your watchlist and your choice of light or dark
            </strong>{" "}
            — the topics you watch, until you stop watching them, and the look you picked while logged
            in.
          </li>
        </ul>

        <h2 className="mt-8 text-lg font-semibold text-ink-plus sm:text-xl">
          What&apos;s public, and what&apos;s never shown
        </h2>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-ink2">
          <strong className="font-semibold text-ink-plus">Public:</strong> your Wikimedia{" "}
          <strong className="font-semibold text-ink-plus">username</strong>, your{" "}
          <strong className="font-semibold text-ink-plus">avatar</strong> (if Wikimedia shares one), and
          the <strong className="font-semibold text-ink-plus">clips and context notes</strong> you
          publish — these appear on your contributor page and on the topics you curate, credited to
          you.
        </p>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-ink2">
          <strong className="font-semibold text-ink-plus">Never shown publicly:</strong> your{" "}
          <strong className="font-semibold text-ink-plus">
            email is never displayed anywhere on wiki+
          </strong>
          , and neither are the other private details from your account. Which videos you upvoted or
          ruled out, which topics you watch, and any reviewer role you hold, are not shown on your
          public page either.
        </p>

        <p className="mt-8 text-[0.95rem] leading-relaxed text-ink2">
          That&apos;s the whole picture for the prototype. Questions about your Wikimedia account
          itself are covered by Wikimedia&apos;s own privacy policy.
        </p>

        <p className="mt-8">
          <Link
            href="/"
            className="text-[0.95rem] font-bold text-link hover:underline focus-visible:underline"
          >
            <span aria-hidden>←</span> Back to wiki+
          </Link>
        </p>
      </main>
      <SiteFooter containerClassName="mx-auto max-w-[640px] px-4" />
    </>
  );
}
