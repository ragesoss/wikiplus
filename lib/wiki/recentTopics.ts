import type { FullArticle } from "./article";

// The topics this tab showed last. Going back to one shows it at once and asks Wikipedia for nothing
// (docs/TOPIC_PAGE_DESIGN.md, "Back to the same spot"). Only what comes from Wikipedia is kept: a topic's
// videos are read every time. A reload starts over.

/** What a lookup at Wikipedia says about an address: which article it is, under which names. */
export interface TopicIdentity {
  qid: string | null;
  canonicalTitle: string;
  displayTitle: string;
}

export interface RecentTopic {
  topic: TopicIdentity;
  /** The article, once it is here. */
  article: FullArticle | null;
  /** The request for it, while it runs and after. */
  request: Promise<FullArticle> | null;
}

const KEPT = 6;
let recent: RecentTopic[] = [];

export const recallTopic = (title: string | null): RecentTopic | null =>
  recent.find((r) => r.topic.canonicalTitle === title) ?? null;

/** Makes this the last topic shown. */
export function rememberTopic(topic: TopicIdentity): void {
  const known = recallTopic(topic.canonicalTitle);
  recent = [
    known ?? { topic, article: null, request: null },
    ...recent.filter((r) => r !== known),
  ].slice(0, KEPT);
}

/**
 * The article of a topic. For a remembered one, `load` runs once, however often the article is asked for: the
 * page opens a second time when its address is corrected, and it goes on with the same request.
 */
export function articleOf(
  topic: TopicIdentity,
  load: () => Promise<FullArticle>,
): Promise<FullArticle> {
  const known = recallTopic(topic.canonicalTitle);
  if (!known) return load();
  known.request ??= load().then(
    (article) => (known.article = article),
    (error) => {
      known.request = null; // "Try again" has to ask again.
      throw error;
    },
  );
  return known.request;
}

export function forgetTopics(): void {
  recent = [];
}
