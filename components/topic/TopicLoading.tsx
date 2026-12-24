import { SiteHeader, TopicHeaderSearch } from "@/components/header/SiteHeader";
import { HeaderAuth } from "@/components/header/HeaderAuth";
import { MAIN_CONTENT_ID } from "@/components/chrome/SkipLink";
import { ArticleSkeleton } from "@/components/topic/ArticleBody";
import {
  PlusAsideSkeleton,
  PlusBandSkeleton,
} from "@/components/topic/PlusSkeleton";

// TopicLoading — the Topic page before anything about the topic is known: the server's first HTML for
// every `/topic/...` address, and the hop from a bare path to its topic (docs/design/ux-joy-pass.md
// §4.1). It is the real header over the same masthead grid and skeletons `TopicView` renders while it
// loads, so nothing moves when the app takes over. Keep the wrappers in step with `TopicView`'s.
//
// It never shows the article's title: the address may resolve to a different canonical title, and a
// heading that swaps itself is worse than a skeleton that fills in.
export function TopicLoading() {
  return (
    <>
      <SiteHeader
        host="topic"
        search={<TopicHeaderSearch />}
        auth={<HeaderAuth />}
      />
      <main id={MAIN_CONTENT_ID} tabIndex={-1}>
        <div className="topic-illum">
          <div className="mx-auto max-w-[1200px] px-5">
            <div className="grid grid-cols-1 gap-7 pt-6 lg:grid-cols-[1fr_360px]">
              <div className="min-w-0">
                <ArticleSkeleton />
              </div>
              <PlusAsideSkeleton />
            </div>
          </div>
        </div>
        <PlusBandSkeleton />
      </main>
    </>
  );
}
