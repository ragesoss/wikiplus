import "server-only";

import { count, eq, gte, lte, sql } from "drizzle-orm";
import { SearchesUsedUpError, type RawCandidate } from "@/lib/candidates/types";
import { normalizeResponse } from "@/lib/candidates/youtube";
import { getDb } from "@/lib/db/client";
import { youtubeSearch } from "@/lib/db/schema";

// What YouTube finds for an article. YouTube allows 100 searches a day, for all visitors together, so the server
// searches once per title and keeps the answer for everyone (docs/ARCHITECTURE.md, "One search for everyone").

const SEARCH = "https://www.googleapis.com/youtube/v3/search";
/** The key is limited to requests that name this site (docs/ops/vps-setup.md, "YouTube referrer allowlist"). */
const SITE = "https://wikiplus.video/";
/** More than the page shows: some of them may be curated or dismissed already. */
const MAX_RESULTS = 12;
/** Somebody is looking at "Finding videos…". */
const TIMEOUT_MS = 5000;

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long an answer does without a new search. "Nothing found" may be a hiccup, so it gets a day. */
const FRESH_MS = 14 * DAY_MS;
const FRESH_EMPTY_MS = DAY_MS;
/** YouTube's policy allows 30 days, and a browser keeps an answer for one of them (lib/candidates/cache.ts). */
const KEEP_MS = 29 * DAY_MS;
/** Once a day has had this many searches, only people who are logged in can start one: they curate. */
const READERS_UP_TO = 70;
/** Once YouTube has refused, it isn't asked again for this long. */
const PAUSE_MS = 15 * 60 * 1000;

let pausedUntil = 0;
/** The searches under way, by title. */
const running = new Map<string, Promise<RawCandidate[]>>();

export interface Asker {
  /** A search engine's crawler. It gets what is there and never causes a search. */
  robot: boolean;
  /** Logged in. */
  contributor: boolean;
}

/**
 * The videos for an article title. Throws `SearchesUsedUpError` when there is no answer to give until YouTube allows
 * more searches; any other error means that YouTube didn't answer this time.
 */
export async function videosFor(
  title: string,
  asker: Asker,
): Promise<RawCandidate[]> {
  const kept = await keptAnswer(title);
  if (kept?.fresh) return kept.videos;
  if (asker.robot) return kept?.videos ?? [];
  try {
    return await search(title, asker);
  } catch (error) {
    if (kept) return kept.videos;
    throw error;
  }
}

async function keptAnswer(title: string) {
  const [row] = await getDb()
    .select()
    .from(youtubeSearch)
    .where(eq(youtubeSearch.title, title));
  if (!row) return null;
  const { videos } = row;
  const age = Date.now() - row.searchedAt.getTime();
  if (age >= KEEP_MS) return null;
  return { videos, fresh: age < (videos.length ? FRESH_MS : FRESH_EMPTY_MS) };
}

async function search(
  title: string,
  { contributor }: Asker,
): Promise<RawCandidate[]> {
  const underWay = running.get(title);
  if (underWay) return underWay;
  if (Date.now() < pausedUntil) throw new SearchesUsedUpError();
  if (!contributor && (await searchesToday()) >= READERS_UP_TO)
    throw new SearchesUsedUpError();
  // Somebody else may have started this one while we were counting.
  return running.get(title) ?? start(title);
}

/** The count starts again at midnight Pacific, as YouTube's does. */
async function searchesToday(): Promise<number> {
  const midnight = sql`date_trunc('day', ${new Date().toISOString()}::timestamptz, 'America/Los_Angeles')`;
  const [{ n }] = await getDb()
    .select({ n: count() })
    .from(youtubeSearch)
    .where(gte(youtubeSearch.searchedAt, midnight));
  return n;
}

function start(title: string): Promise<RawCandidate[]> {
  const answer = askYouTube(title).finally(() => running.delete(title));
  running.set(title, answer);
  return answer;
}

async function askYouTube(title: string): Promise<RawCandidate[]> {
  // Next.js writes the key into the build. Only this file may read it: anywhere else, browsers could get it, too.
  const key = process.env.NEXT_PUBLIC_YOUTUBE_API_KEY?.trim() ?? "";
  const question = new URLSearchParams({
    part: "snippet",
    type: "video",
    maxResults: String(MAX_RESULTS),
    q: title,
    key,
  });
  const res = await fetch(`${SEARCH}?${question}`, {
    headers: { Referer: SITE },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw await refusal(res);
  const videos = normalizeResponse(await res.json());

  const db = getDb();
  const searchedAt = new Date();
  await db
    .delete(youtubeSearch)
    .where(lte(youtubeSearch.searchedAt, new Date(Date.now() - KEEP_MS)));
  await db
    .insert(youtubeSearch)
    .values({ title, videos, searchedAt })
    .onConflictDoUpdate({
      target: youtubeSearch.title,
      set: { videos, searchedAt },
    });
  return videos;
}

/** Why YouTube refused, for the server's log. A limit that is used up comes as 429 or as 403 with a reason. */
async function refusal(res: Response): Promise<Error> {
  const { error } = await res.json().catch(() => ({}));
  const why = `YouTube search: ${res.status} ${error?.message ?? ""}`;
  console.error(why);
  const reason = error?.errors?.[0]?.reason ?? "";
  if (res.status !== 429 && !/quota|limit/i.test(reason)) return new Error(why);
  pausedUntil = Date.now() + PAUSE_MS;
  return new SearchesUsedUpError();
}
