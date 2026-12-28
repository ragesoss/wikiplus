// @vitest-environment node
import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { RawCandidate } from "@/lib/candidates/types";
import type { Db } from "@/lib/db/client";
import { youtubeSearch } from "@/lib/db/schema";
import { makeTestDb, type TestDb } from "./helpers/pglite-db";

// One YouTube search for everyone (docs/specs/shared-video-search.md): the real endpoint on in-memory Postgres.
// Only YouTube is stood in for.

let currentDb: Db;
let session: { user: { contributorId: number } } | null = null;
vi.mock("@/lib/db/client", () => ({ getDb: () => currentDb }));
vi.mock("@/lib/auth/config", () => ({ auth: async () => session }));

const KEY = "the-secret-key";
const NOON = "2026-12-28T20:00:00Z"; // Pacific time
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** YouTube's answer: a video named after the question, and after how many there were before it. */
const found = async (url: string) => {
  const title = `${new URL(url).searchParams.get("q")} ${youtube.mock.calls.length}`;
  const video = { id: { videoId: title }, snippet: { title } };
  return Response.json({ items: [video] });
};
const nothing = async () => Response.json({ items: [] });
const youtube =
  vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

const refusal = (status: number, reason: string) => async () =>
  Response.json(
    { error: { code: status, message: "Quota.", errors: [{ reason }] } },
    { status },
  );
const usedUp = refusal(429, "rateLimitExceeded");

let GET: (request: NextRequest) => Promise<Response>;
const ask = (query: string, browser = "Mozilla/5.0 (iPhone) Safari/604.1") =>
  GET(
    new NextRequest(`https://wikiplus.video/api/candidates${query}`, {
      headers: { "User-Agent": browser },
    }),
  );
/** Open a topic: the captions of the videos, or the status if there is no answer. */
async function visit(title: string, browser?: string) {
  const res = await ask(`?title=${encodeURIComponent(title)}`, browser);
  if (!res.ok) return res.status;
  return ((await res.json()) as RawCandidate[]).map((v) => v.caption);
}
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
const kept = async () =>
  (await currentDb.select().from(youtubeSearch)).map((row) => row.title).sort();

let h: TestDb;
beforeAll(async () => {
  h = await makeTestDb();
  currentDb = h.db;
});
afterAll(() => h.close());
beforeEach(async () => {
  await h.db.delete(youtubeSearch);
  session = null;
  youtube.mockReset().mockImplementation(found);
  vi.stubGlobal("fetch", youtube);
  vi.stubEnv("NEXT_PUBLIC_YOUTUBE_API_KEY", `${KEY}\n`); // as a secret that was saved with its line break
  vi.stubEnv("NEXT_PUBLIC_YOUTUBE_SEARCH", "on");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOON) });
  // A server that has just started: no refusal remembered, no search under way.
  vi.resetModules();
  ({ GET } = await import("@/app/api/candidates/route"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("one search for everyone", () => {
  it("gives the next visitor what the first one's search found", async () => {
    expect(await visit("Cat")).toEqual(["Cat 1"]);
    expect(await visit("Cat")).toEqual(["Cat 1"]);
    expect(await visit("Dog")).toEqual(["Dog 2"]);
    expect(youtube).toHaveBeenCalledTimes(2);
  });

  it("looks again after two weeks", async () => {
    await visit("Cat");
    later(14 * DAY - 1);
    expect(await visit("Cat")).toEqual(["Cat 1"]);
    later(1);
    expect(await visit("Cat")).toEqual(["Cat 2"]);
    later(14 * DAY - 1);
    expect(await visit("Cat")).toEqual(["Cat 2"]);
  });

  it("looks again the next day if there was nothing", async () => {
    youtube.mockImplementationOnce(nothing);
    expect(await visit("Cat")).toEqual([]);
    later(DAY - 1);
    expect(await visit("Cat")).toEqual([]);
    later(1);
    expect(await visit("Cat")).toEqual(["Cat 2"]);
  });

  it("is enough for a class that opens a topic at the same moment", async () => {
    let arrives!: () => void;
    const onItsWay = new Promise<void>((resolve) => (arrives = resolve));
    youtube.mockImplementation((url) => onItsWay.then(() => found(url)));
    const visits = Array.from({ length: 30 }, () => visit("Cat"));
    // The database answers in turn, so after these everyone has looked for a kept answer and found none.
    for (let i = 0; i < 3; i++) await h.db.execute(sql`select 1`);
    arrives();
    expect(new Set((await Promise.all(visits)).flat())).toEqual(
      new Set(["Cat 1"]),
    );
    expect(youtube).toHaveBeenCalledTimes(1);
  });

  it("asks YouTube for videos on the title, in the site's name", async () => {
    await visit("Bell hooks & co.");
    const [url, { headers }] = youtube.mock.calls[0];
    expect(url).toMatch(/^https:\/\/www\.googleapis\.com\/youtube\/v3\/search\?/);
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      part: "snippet",
      type: "video",
      maxResults: "12",
      q: "Bell hooks & co.",
      key: KEY,
    });
    expect(headers).toMatchObject({ Referer: "https://wikiplus.video/" });
  });
});

describe("when YouTube refuses", () => {
  it.each([
    ["with 429", usedUp],
    ["with 403 and a reason", refusal(403, "quotaExceeded")],
    ["without a word", async () => new Response("", { status: 429 })],
  ])("%s, nobody asks it for 15 minutes", async (_, refuses) => {
    youtube.mockImplementationOnce(refuses);
    expect(await visit("Cat")).toBe(503);
    later(HOUR / 4 - 1);
    expect(await visit("Cat")).toBe(503);
    expect(await visit("Dog")).toBe(503);
    expect(youtube).toHaveBeenCalledTimes(1);
    later(1);
    expect(await visit("Cat")).toEqual(["Cat 2"]);
  });

  it("still shows what it has, until that is 29 days old", async () => {
    await visit("Cat");
    youtube.mockImplementation(usedUp);
    later(29 * DAY - 1);
    expect(await visit("Cat")).toEqual(["Cat 1"]);
    expect(youtube).toHaveBeenCalledTimes(2);
    later(1);
    expect(await visit("Cat")).toBe(503);
  });
});

describe("when YouTube doesn't answer", () => {
  it.each([
    ["can't be reached", () => Promise.reject(new TypeError("fetch failed"))],
    ["is down", async () => new Response("Sorry", { status: 500 })],
    ["doesn't accept the key", refusal(403, "forbidden")],
  ])("because it %s, the next visit asks again", async (_, fails) => {
    youtube.mockImplementationOnce(fails);
    await expect(visit("Cat")).rejects.toThrow();
    expect(await visit("Cat")).toEqual(["Cat 2"]);
    youtube.mockImplementationOnce(fails);
    later(20 * DAY);
    expect(await visit("Cat")).toEqual(["Cat 2"]);
    expect(await visit("Cat")).toEqual(["Cat 4"]);
  });
});

it("keeps nothing longer than 29 days", async () => {
  await visit("Cat");
  later(DAY);
  await visit("Dog");
  later(28 * DAY);
  await visit("Cow");
  expect(await kept()).toEqual(["Cow", "Dog"]);
});

describe("who can start a search", () => {
  it.each(["Googlebot/2.1", "bingbot/2.0", "Applebot/0.1"])(
    "not the robot %s, which gets what is there",
    async (robot) => {
      expect(await visit("Cat", `Mozilla/5.0 (compatible; ${robot})`)).toEqual([]);
      expect(youtube).not.toHaveBeenCalled();
      await visit("Cat");
      later(20 * DAY);
      expect(await visit("Cat", `Mozilla/5.0 (compatible; ${robot})`)).toEqual([
        "Cat 1",
      ]);
      expect(youtube).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["winter", "2026-12-29T08:00:00Z"],
    ["summer", "2027-07-01T07:00:00Z"],
  ])(
    "readers, 70 times until midnight Pacific in %s; contributors always",
    async (_, midnight) => {
      const start = Date.parse(midnight);
      const videos: RawCandidate[] = [];
      const row = (n: number, searchedAt: number) => ({
        title: `Topic ${n}`,
        videos,
        searchedAt: new Date(searchedAt),
      });
      await h.db.insert(youtubeSearch).values([
        // The day before. The last moment of it doesn't count.
        ...Array.from({ length: 50 }, (_, n) => row(n, start - DAY - 1)),
        ...Array.from({ length: 69 }, (_, n) => row(100 + n, start - DAY)),
      ]);
      vi.setSystemTime(start - 1);
      expect(await visit("Cat")).toEqual(["Cat 1"]);
      expect(await visit("Dog")).toBe(503);
      session = { user: { contributorId: 1 } };
      expect(await visit("Dog")).toEqual(["Dog 2"]);
      session = null;
      expect(await visit("Dog")).toEqual(["Dog 2"]);
      expect(await visit("Cow")).toBe(503);
      later(1);
      expect(await visit("Cow")).toEqual(["Cow 3"]);
    },
  );
});

describe("a question that can't have an answer", () => {
  it.each(["", "?title=", "?title=%20", `?title=${"%C3%A9".repeat(128)}`])(
    "isn't passed on: %s",
    async (query) => {
      expect((await ask(query)).status).toBe(400);
      expect(youtube).not.toHaveBeenCalled();
    },
  );

  it("isn't passed on when there is no key", async () => {
    vi.stubEnv("NEXT_PUBLIC_YOUTUBE_SEARCH", "");
    expect(await visit("Cat")).toBe(404);
    expect(youtube).not.toHaveBeenCalled();
  });
});
