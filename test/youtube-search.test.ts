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
const noConnection = () => Promise.reject(new TypeError("fetch failed"));
/** It never answers, until the server stops waiting. */
const silence = (_: string, { signal }: RequestInit) =>
  new Promise<never>((_, reject) => {
    signal!.addEventListener("abort", () => reject(signal!.reason));
  });

/** YouTube takes its time until the returned function is called. */
function hold() {
  let answers!: () => void;
  const onItsWay = new Promise<void>((resolve) => (answers = resolve));
  youtube.mockImplementation((url) => onItsWay.then(() => found(url)));
  return answers;
}
/** The database answers in turn, so afterwards everybody has looked for a kept answer, and has counted. */
async function everyoneHasLooked() {
  for (let i = 0; i < 3; i++) await h.db.execute(sql`select 1`);
}
/** It takes its time with the `nth` thing it is asked for from now on, until the returned function is called. */
function holdTable(nth: number) {
  let answers!: () => void;
  const onItsWay = new Promise<void>((resolve) => (answers = resolve));
  const select = h.db.select.bind(h.db) as (fields?: object) => {
    from: (table: unknown) => { where: (which: unknown) => Promise<unknown> };
  };
  let n = 0;
  vi.spyOn(h.db, "select").mockImplementation(((fields?: object) => {
    if (++n !== nth) return select(fields);
    const where = async (table: unknown, which: unknown) => {
      const rows = await select(fields).from(table).where(which);
      await onItsWay;
      return rows;
    };
    return { from: (table: unknown) => ({ where: (w: unknown) => where(table, w) }) };
  }) as never);
  return answers;
}

let GET: (request: NextRequest) => Promise<Response>;
/** A server that has just started: no refusal remembered, no search under way, none counted. */
async function start() {
  vi.resetModules();
  ({ GET } = await import("@/app/api/candidates/route"));
}
async function ask(
  query: string,
  browser = "Mozilla/5.0 (iPhone) Safari/604.1",
) {
  const res = await GET(
    new NextRequest(`https://wikiplus.video/api/candidates${query}`, {
      headers: { "User-Agent": browser },
    }),
  );
  const everything = [...res.headers].join() + (await res.clone().text());
  expect(everything).not.toContain(KEY);
  return res;
}
/** Open a topic: the captions of the videos, or the status if there is no answer. */
async function visit(title: string, browser?: string) {
  const res = await ask(`?title=${encodeURIComponent(title)}`, browser);
  if (!res.ok) return res.status;
  return ((await res.json()) as RawCandidate[]).map((v) => v.caption);
}
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
/** Once a search that nobody waits for has ended. */
const soon = (check: () => unknown) => vi.waitFor(check, { timeout: 4000 });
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
  await start();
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

  it("is done again after two weeks, and nobody waits for it", async () => {
    await visit("Cat");
    later(14 * DAY - 1);
    expect(await visit("Cat")).toEqual(["Cat 1"]);
    await everyoneHasLooked();
    expect(youtube).toHaveBeenCalledTimes(1);
    later(1);
    const answers = hold();
    expect(await visit("Cat")).toEqual(["Cat 1"]);
    expect(await visit("Cat")).toEqual(["Cat 1"]);
    answers();
    await soon(async () => expect(await visit("Cat")).toEqual(["Cat 2"]));
    later(13 * DAY);
    expect(await visit("Cat")).toEqual(["Cat 2"]);
    await everyoneHasLooked();
    expect(youtube).toHaveBeenCalledTimes(2);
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
    const answers = hold();
    const visits = Array.from({ length: 30 }, () => visit("Cat"));
    await everyoneHasLooked();
    answers();
    expect(new Set((await Promise.all(visits)).flat())).toEqual(
      new Set(["Cat 1"]),
    );
    expect(youtube).toHaveBeenCalledTimes(1);
  });

  it("is enough for somebody who comes just as it ends", async () => {
    const youtubeAnswers = hold();
    const first = visit("Cat");
    await everyoneHasLooked();
    // The second visitor looks before the answer is written, and hears that there is none afterwards.
    const tableAnswers = holdTable(1);
    const second = visit("Cat");
    await everyoneHasLooked();
    youtubeAnswers();
    expect(await first).toEqual(["Cat 1"]);
    tableAnswers();
    expect(await second).toEqual(["Cat 1"]);
    expect(youtube).toHaveBeenCalledTimes(1);
  });

  it("asks YouTube for videos on the title, in the site's name", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    await visit("Bell hooks & co.");
    const [url, { headers, signal }] = youtube.mock.calls[0];
    expect(url).toMatch(/^https:\/\/www\.googleapis\.com\/youtube\/v3\/search\?/);
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      part: "snippet",
      type: "video",
      maxResults: "12",
      q: "Bell hooks & co.",
      key: KEY,
    });
    expect(headers).toMatchObject({ Referer: "https://wikiplus.video/" });
    expect(limit).toHaveBeenCalledWith(5000);
    expect(signal).toBe(limit.mock.results[0].value);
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
    session = { user: { contributorId: 1 } };
    expect(await visit("Dog")).toBe(503);
    expect(youtube).toHaveBeenCalledTimes(1);
    later(1);
    expect(await visit("Cat")).toEqual(["Cat 2"]);
  });

  it("not even somebody who was about to ask does", async () => {
    youtube.mockImplementation(usedUp);
    // Both look for a kept answer, and both count. The second one's count comes after the refusal.
    const tableAnswers = holdTable(4);
    const visits = [visit("Cat"), visit("Dog")];
    expect(await visits[0]).toBe(503);
    tableAnswers();
    expect(await visits[1]).toBe(503);
    expect(youtube).toHaveBeenCalledTimes(1);
  });

  it("still shows what it has, until that is 29 days old", async () => {
    await visit("Cat");
    youtube.mockImplementation(usedUp);
    later(29 * DAY - 1);
    expect(await visit("Cat")).toEqual(["Cat 1"]);
    later(1);
    expect(await visit("Cat")).toBe(503);
  });

  it("doesn't pass off an old 'nothing found' as an answer", async () => {
    youtube.mockImplementationOnce(nothing).mockImplementation(usedUp);
    expect(await visit("Cat")).toEqual([]);
    later(DAY);
    expect(await visit("Cat")).toBe(503);
  });
});

describe("when YouTube doesn't answer", () => {
  it.each([
    ["can't be reached", noConnection],
    ["is down", async () => new Response("Sorry", { status: 500 })],
    ["doesn't accept the key", refusal(403, "forbidden")],
  ])("because it %s, the next visit asks again", async (_, fails) => {
    youtube.mockImplementationOnce(fails);
    await expect(visit("Cat")).rejects.toThrow();
    expect(await visit("Cat")).toEqual(["Cat 2"]);

    youtube.mockImplementationOnce(fails);
    later(20 * DAY);
    vi.mocked(console.error).mockClear();
    expect(await visit("Cat")).toEqual(["Cat 2"]);
    await soon(() => expect(console.error).toHaveBeenCalled());
    await soon(async () => expect(await visit("Cat")).toEqual(["Cat 4"]));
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
  it.each([
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 Chrome/141.0 Mobile Safari/537.36 (compatible; GoogleOther)",
    "Mozilla/5.0 (X11; Linux x86_64; Storebot-Google/1.0) Chrome/79.0",
    "Mozilla/5.0 (Linux; Android 11) Chrome/141.0 Safari/537.36 Chrome-Lighthouse",
    "Mozilla/5.0 Chrome/141.0 Safari/537.36 BingPreview/1.0b",
    "Mozilla/5.0 Chrome/141.0 Safari/537.36; HubSpot Crawler",
    "Screaming Frog SEO Spider/21.0",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  ])("not the robot %s, which gets what is there", async (robot) => {
    expect(await visit("Cat", robot)).toEqual([]);
    expect(youtube).not.toHaveBeenCalled();
    await visit("Cat");
    later(20 * DAY);
    expect(await visit("Cat", robot)).toEqual(["Cat 1"]);
    await visit("Dog");
    expect(youtube).toHaveBeenCalledTimes(2);
  });

  it.each([
    "Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20) Chrome/120.0 Mobile Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile/15E148 Tumblr/iPhone/38.0",
  ])("somebody with the browser %s", async (browser) => {
    expect(await visit("Cat", browser)).toEqual(["Cat 1"]);
  });

  it.each([
    ["in winter", "2026-12-28T08:00:00Z", "2026-12-29T08:00:00Z"],
    ["in summer", "2027-06-30T07:00:00Z", "2027-07-01T07:00:00Z"],
    ["when an hour is missing", "2027-03-14T08:00:00Z", "2027-03-15T07:00:00Z"],
    ["when there is one more", "2027-11-07T07:00:00Z", "2027-11-08T08:00:00Z"],
  ])(
    "readers, 70 times from midnight to midnight Pacific %s; contributors always",
    async (_, from, to) => {
      const [begins, ends] = [Date.parse(from), Date.parse(to)];
      const videos: RawCandidate[] = [];
      const row = (n: number, searchedAt: number) => ({
        title: `Topic ${n}`,
        videos,
        searchedAt: new Date(searchedAt),
      });
      await h.db.insert(youtubeSearch).values([
        ...Array.from({ length: 50 }, (_, n) => row(n, begins - 1)),
        ...Array.from({ length: 68 }, (_, n) => row(100 + n, begins)),
      ]);
      vi.setSystemTime(ends - 1);
      await start();
      expect(await visit("Cat")).toEqual(["Cat 1"]);
      expect(await visit("Dog")).toEqual(["Dog 2"]);
      expect(await visit("Cow")).toBe(503);
      session = { user: { contributorId: 1 } };
      expect(await visit("Cow")).toEqual(["Cow 3"]);
      session = null;
      expect(await visit("Cow")).toEqual(["Cow 3"]);
      expect(await visit("Hen")).toBe(503);
      later(1);
      expect(await visit("Hen")).toEqual(["Hen 4"]);
    },
  );

  it("readers, 70 times, also when 100 come at the same moment", async () => {
    const answers = hold();
    const visits = Array.from({ length: 100 }, (_, n) => visit(`Topic ${n}`));
    await everyoneHasLooked();
    answers();
    const refused = (await Promise.all(visits)).filter((v) => v === 503);
    expect(refused).toHaveLength(30);
    expect(youtube).toHaveBeenCalledTimes(70);
    later(12 * HOUR - 1);
    expect(await visit("Cat")).toBe(503);
    later(1);
    expect(await visit("Cat")).toEqual(["Cat 71"]);
  });

  const seventyVisits = async () => {
    for (let n = 0; n < 70; n++) await visit(`Topic ${n}`).catch(() => {});
  };

  it.each([
    ["nothing usable", async () => new Response("<html>Sorry")],
    ["nothing", silence],
  ])("readers, 70 times, also when %s comes back", async (_, answers) => {
    const soonOver = AbortSignal.timeout.bind(AbortSignal, 1);
    vi.spyOn(AbortSignal, "timeout").mockImplementation(soonOver);
    youtube.mockImplementation(answers);
    await seventyVisits();
    expect(await visit("Cat")).toBe(503);
    expect(youtube).toHaveBeenCalledTimes(70);
  });

  it.each([
    ["YouTube refused", refusal(403, "forbidden")],
    ["YouTube never got", noConnection],
  ])("readers, 70 times, not counting those that %s", async (_, fails) => {
    youtube.mockImplementation(fails);
    await seventyVisits();
    youtube.mockImplementation(found);
    await seventyVisits();
    expect(youtube).toHaveBeenCalledTimes(140);
    expect(await visit("Cat")).toBe(503);
  });
});

describe("a question that can't have an answer", () => {
  it.each([
    "",
    "?title=",
    "?title=%20",
    "?title=Cat%00s",
    `?title=${"%C3%A9".repeat(128)}`,
  ])("isn't passed on: %s", async (query) => {
    expect((await ask(query)).status).toBe(400);
    expect(youtube).not.toHaveBeenCalled();
  });

  it("isn't passed on when there is no key", async () => {
    vi.stubEnv("NEXT_PUBLIC_YOUTUBE_SEARCH", "");
    expect(await visit("Cat")).toBe(404);
    expect(youtube).not.toHaveBeenCalled();
  });
});
