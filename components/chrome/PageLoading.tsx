import { AuthControl } from "@/components/auth/AuthControl";
import { SiteHeader } from "@/components/header/SiteHeader";
import { MAIN_CONTENT_ID } from "@/components/chrome/SkipLink";

// PageLoading — the first HTML of a content page that finishes loading in the browser. It is the real
// header over one calm line, so the page is recognizably wiki+ from the first frame and the header
// doesn't move when the view takes over (docs/design/ux-joy-pass.md §4.1). `collapsed` matches the
// slim header of the full-window feeds.
export function PageLoading({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <>
      <SiteHeader
        host="page"
        collapsed={collapsed}
        auth={<AuthControl variant="home" />}
      />
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="mx-auto max-w-[760px] px-5 py-10"
      >
        <p role="status" className="text-sm text-ink2">
          Loading…
        </p>
      </main>
    </>
  );
}
