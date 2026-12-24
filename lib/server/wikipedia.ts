import "server-only";

import { NO_ARTICLE_MARKER } from "@/lib/auth/auth-error";
import type { Topic } from "@/lib/data/types";
import { plainDescription } from "@/lib/wiki/plainDescription";

// What a topic is called. A topic's title is on every card and makes its address, and a browser can send any
// title, so the server asks Wikipedia before it saves one (docs/ARCHITECTURE.md, "A topic is called what Wikipedia
// calls it"). This is all the server asks: a reader's own browser fetches the articles.

const API = "https://en.wikipedia.org/w/api.php";
// Wikimedia etiquette: who is asking, and where to find them. The question says nothing about the person.
const UA = "wiki+/0.0 (prototype; https://wikiplus.video/)";
/** Somebody is waiting for their note to be published. */
const TIMEOUT_MS = 5000;

/** Wikipedia has no such article for the topic. Trying again doesn't help. */
export class NoArticleError extends Error {
  readonly code = NO_ARTICLE_MARKER;
  /** The one field a production browser receives (lib/auth/auth-error.ts). */
  readonly digest = NO_ARTICLE_MARKER;
  constructor(
    message = `${NO_ARTICLE_MARKER}: that title isn't the topic's article.`,
  ) {
    super(message);
    this.name = "NoArticleError";
  }
}

/** The parts of a page in the API's answer that matter here. A title without an article has no `pageprops`. */
interface Page {
  /** The namespace: 0 for an article. A category or a help page can have a Wikidata ID, too. */
  ns: number;
  title: string;
  description?: string;
  pageprops?: { wikibase_item?: string };
}

/**
 * The topic as Wikipedia has it: the title and the short description of the article found under `title`
 * (redirects followed), if that article has the topic's Wikidata ID. Throws `NoArticleError` if it hasn't. Any
 * other error means that Wikipedia didn't answer, which says nothing about the topic.
 */
export async function topicOnWikipedia({ qid, title }: Topic): Promise<Topic> {
  const question = new URLSearchParams({
    action: "query",
    prop: "pageprops|description",
    ppprop: "wikibase_item",
    redirects: "1",
    titles: title,
    format: "json",
  });
  const res = await fetch(`${API}?${question}`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Wikipedia lookup failed: ${res.status}`);
  const answer = await res.json();
  // The API reports its own trouble with HTTP 200, for example while it is busy.
  if (answer.error)
    throw new Error(`Wikipedia lookup failed: ${answer.error.code}`);
  const pages: Page[] = Object.values(answer.query?.pages ?? {});
  const article = pages.find(
    ({ ns, pageprops }) => ns === 0 && pageprops?.wikibase_item === qid,
  );
  if (!article) throw new NoArticleError();
  return {
    qid,
    title: article.title,
    description: plainDescription(article.description) || undefined,
  };
}
