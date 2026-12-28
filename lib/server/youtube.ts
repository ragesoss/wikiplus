import "server-only";

import { and, count, eq, gte, lt, lte, sql } from "drizzle-orm";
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
/** YouTube's policy allows 30 days, and a browser uses an answer for one of them (lib/candidates/cache.ts). */
const KEEP_MS = 29 * DAY_MS;
/** From this age on, a visitor still gets the answer, and YouTube is asked again for whoever comes next. */
const RENEW_MS = 14 * DAY_MS;
/** "Nothing found" may be a hiccup. */
const KEEP_NOTHING_MS = DAY_MS;
/** Once a day has had this many searches, only people who are logged in can start one: they curate. */
const READERS_UP_TO = 70;
/** YouTube's day starts at midnight here. */
const TIME_ZONE = "America/Los_Angeles";
/** Once YouTube has refused, it isn't asked again for this long. */
const PAUSE_MS = 15 * 60 * 1000;

let pausedUntil = 0;
/** The searches under way, by title. */
const running = new Map<string, Promise<RawCandidate[]>>();
/** This server counts its searches itself. The table knows those from before it started. */
const SERVER_START = new Date();
let own = { day: "", searches: 0 };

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
  // Before the table is read: a search that ends in the meantime would be missing in both places.
  const underWay = running.get(title);
  const kept = await keptAnswer(title);
  if (asker.robot) return kept?.videos ?? [];
  if (kept && !kept.old) return kept.videos;
  const found = underWay ?? search(title, asker);
  if (!kept) return found;
  // Nobody waits for this one, so a failure shows up only here.
  found.catch((error) => {
    if (!(error instanceof SearchesUsedUpError)) console.error(error);
  });
  return kept.videos;
}

async function keptAnswer(title: string) {
  const [row] = await getDb()
    .select()
    .from(youtubeSearch)
    .where(eq(youtubeSearch.title, title));
  if (!row) return null;
  const { videos } = row;
  const age = Date.now() - row.searchedAt.getTime();
  if (age >= (videos.length ? KEEP_MS : KEEP_NOTHING_MS)) return null;
  return { videos, old: age >= RENEW_MS };
}

async function search(
  title: string,
  { contributor }: Asker,
): Promise<RawCandidate[]> {
  const earlier = await earlierSearches();
  // Nothing waits between here and the start of the search, so visitors who come together can't all slip through.
  const underWay = running.get(title);
  if (underWay) return underWay;
  if (Date.now() < pausedUntil) throw new SearchesUsedUpError();
  if (!contributor && earlier + ownToday().searches >= READERS_UP_TO)
    throw new SearchesUsedUpError();
  const answer = askYouTube(title).finally(() => running.delete(title));
  running.set(title, answer);
  return answer;
}

/** Today's searches from before this server started. */
async function earlierSearches(): Promise<number> {
  const { searchedAt } = youtubeSearch;
  const midnight = sql`date_trunc('day', ${new Date().toISOString()}::timestamptz, ${TIME_ZONE})`;
  const [{ n }] = await getDb()
    .select({ n: count() })
    .from(youtubeSearch)
    .where(and(gte(searchedAt, midnight), lt(searchedAt, SERVER_START)));
  return n;
}

function ownToday() {
  const day = new Date().toLocaleDateString("en-US", { timeZone: TIME_ZONE });
  if (own.day !== day) own = { day, searches: 0 };
  return own;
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
  // It counts from its start, and also if nothing usable comes back, because YouTube may have counted it.
  const today = ownToday();
  today.searches++;
  const res = await fetch(`${SEARCH}?${question}`, {
    headers: { Referer: SITE },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch((error) => {
    // Without a connection, YouTube never got the question. If it only took too long, it may have.
    if (error.name !== "TimeoutError") today.searches--;
    throw error;
  });
  if (!res.ok) {
    today.searches--; // Else a key that YouTube doesn't accept would use up the readers' share.
    throw await refusal(res);
  }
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
