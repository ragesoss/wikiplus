// @vitest-environment node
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
import { findOrCreateContributor } from "@/lib/auth/contributor";
import {
  isAuthRequired,
  isNoArticle,
  isRateLimited,
} from "@/lib/auth/auth-error";
import type { Db } from "@/lib/db/client";
import { DrizzleDataStore } from "@/lib/db/drizzle-store";
import { topic, writeEvent } from "@/lib/db/schema";
import type { Topic } from "@/lib/data/types";
import { makeTestDb, type TestDb } from "./helpers/pglite-db";

// A topic is called what Wikipedia calls it (docs/specs/ux-joy-pass.md AC43): the real Server Action and the real
// question to Wikipedia, on in-memory Postgres. Only the network is stood in for.

vi.unmock("@/lib/server/wikipedia");

let currentDb: Db;
let currentSession: {
  user: { contributorId: number; username: string };
} | null = null;
vi.mock("@/lib/db/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/client")>();
  return { ...actual, getDb: () => currentDb };
});
vi.mock("@/lib/auth/config", () => ({ auth: async () => currentSession }));

/** What the server still does once it has answered. */
const tasks: (() => Promise<void>)[] = vi.hoisted(() => []);
vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => void tasks.push(task),
}));
async function afterwards() {
  for (const task of tasks.splice(0)) await task();
}

import { getTopicAction, upsertTopicAction } from "@/lib/server/actions";

const CAT = {
  qid: "Q146",
  title: "Cat",
  description: "Small domesticated pet",
};

/** Wikipedia's API keeps a no-break space. The article's text comes without (test/article.test.ts). */
const SPACED = CAT.description.replace(" ", "\u00a0");
/** What Wikipedia has: the title or redirect somebody asks for → the page they get. */
const WIKIPEDIA: Record<string, object> = {
  Cat: page(CAT.title, CAT.qid, SPACED),
  "House cat": page(CAT.title, CAT.qid, SPACED),
  Dog: page("Dog", "Q144", "Domesticated canid"),
  Tonicity: page("Tonicity", "Q1326018"),
  "A page without an ID": { pageid: 7, ns: 0, title: "A page without an ID" },
  "Category:Cats": { ...page("Category:Cats", CAT.qid), ns: 14 },
};
function page(title: string, wikibase_item: string, description?: string) {
  return { pageid: 1, ns: 0, title, description, pageprops: { wikibase_item } };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const answer = async (url: string) => {
  const title = new URL(url).searchParams.get("titles")!;
  const found = WIKIPEDIA[title] ?? { ns: 0, title, missing: "" };
  return json({ batchcomplete: "", query: { pages: { "1": found } } });
};
const ask =
  vi.fn<(url: string, init: RequestInit & { headers: object }) => unknown>();

/** Each way to get no answer. */
const SILENCE: [string, () => unknown][] = [
  ["can't be reached", () => Promise.reject(new TypeError("fetch failed"))],
  [
    "takes too long",
    () => Promise.reject(new DOMException("Too late", "TimeoutError")),
  ],
  ["is down", async () => json("Service Unavailable", 503)],
  ["asks for a pause", async () => json("Too Many Requests", 429)],
  [
    "reports an error of its own",
    async () => json({ error: { code: "internal_api_error" } }),
  ],
  [
    "sends a page instead of data",
    async () => new Response("<html>Sorry</html>"),
  ],
];

const store = () => new DrizzleDataStore(currentDb);
let h: TestDb;
let ada: number;
beforeAll(async () => {
  h = await makeTestDb();
  currentDb = h.db;
  const { contributorId } = await findOrCreateContributor(
    { subject: "sub-ada", username: "Ada", email: null },
    h.db,
  );
  ada = contributorId;
});
afterAll(() => h.close());
beforeEach(async () => {
  await h.db.delete(topic);
  await h.db.delete(writeEvent);
  currentSession = { user: { contributorId: ada, username: "Ada" } };
  ask.mockReset().mockImplementation(answer);
  vi.stubGlobal("fetch", ask);
});
afterEach(() => {
  tasks.length = 0;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a topic nobody has saved yet", () => {
  it("gets its title and its short description from Wikipedia, whatever the browser says", async () => {
    const saved = await upsertTopicAction({
      qid: CAT.qid,
      title: "House cat",
      description: "Buy cheap pills",
    });
    expect(saved).toMatchObject(CAT);
    expect(await getTopicAction(CAT.qid)).toMatchObject(CAT);
  });

  it.each([
    ["is another topic's", "Dog"],
    ["leads to no article", "Free gifts"],
    ["is the topic's ID", CAT.qid],
    ["leads to a page without an ID", "A page without an ID"],
    ["is a category's", "Category:Cats"],
  ])("isn't made under a title that %s", async (_, title) => {
    const refusal = await upsertTopicAction({ qid: CAT.qid, title }).catch(
      (err) => err,
    );
    expect(isNoArticle(refusal)).toBe(true);
    expect(await getTopicAction(CAT.qid)).toBeNull();
  });

  it.each(SILENCE)(
    "isn't made when Wikipedia %s, and that is no word about the title",
    async (_, silence) => {
      ask.mockImplementation(silence);
      const failure = await upsertTopicAction(CAT).catch((err) => err);
      expect(failure).toBeInstanceOf(Error);
      expect(isNoArticle(failure)).toBe(false);
      expect(await getTopicAction(CAT.qid)).toBeNull();
      // The same save works as soon as Wikipedia answers again.
      ask.mockImplementation(answer);
      expect(await upsertTopicAction(CAT)).toMatchObject(CAT);
    },
  );
});

describe("a topic on record", () => {
  beforeEach(async () => {
    await store().upsertTopic(CAT);
  });

  it.each<[string, Partial<Topic>]>([
    ["another topic's title", { title: "Dog" }],
    ["a made-up title", { title: "Free gifts" }],
    ["a made-up description", { description: "Buy cheap pills" }],
    ["another spelling of its title", { title: "House cat" }],
  ])("stays as it is when a browser sends %s", async (_, sent) => {
    const write = vi.spyOn(DrizzleDataStore.prototype, "upsertTopic");
    expect(await upsertTopicAction({ ...CAT, ...sent })).toMatchObject(CAT);
    await afterwards();
    expect(ask).toHaveBeenCalledOnce();
    expect(write).not.toHaveBeenCalled();
    expect(await getTopicAction(CAT.qid)).toMatchObject(CAT);
  });

  it("follows the article when Wikipedia renames it, and nobody waits for that", async () => {
    const old = { qid: CAT.qid, title: "Felis catus", description: "A cat" };
    await store().upsertTopic(old);
    expect(await upsertTopicAction(CAT)).toMatchObject(old);
    expect(ask).not.toHaveBeenCalled();
    await afterwards();
    expect(await getTopicAction(CAT.qid)).toMatchObject(CAT);
  });

  it("keeps the description it has when the article has none", async () => {
    const tonicity = { qid: "Q1326018", description: "A pressure gradient" };
    await store().upsertTopic({ ...tonicity, title: "Tonicity (biology)" });
    await upsertTopicAction({ qid: tonicity.qid, title: "Tonicity" });
    await afterwards();
    expect(await getTopicAction(tonicity.qid)).toMatchObject({
      ...tonicity,
      title: "Tonicity",
    });
  });

  it.each(SILENCE)(
    "stays as it is and can be curated when Wikipedia %s",
    async (_, silence) => {
      ask.mockImplementation(silence);
      expect(
        await upsertTopicAction({ ...CAT, title: "House cat" }),
      ).toMatchObject(CAT);
      await afterwards();
      expect(ask).toHaveBeenCalledOnce();
      expect(await getTopicAction(CAT.qid)).toMatchObject(CAT);
    },
  );

  it("asks nothing when nothing would change", async () => {
    expect(await upsertTopicAction(CAT)).toMatchObject(CAT);
    await upsertTopicAction({ qid: CAT.qid, title: CAT.title });
    await afterwards();
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("the question to Wikipedia", () => {
  it("goes to one address, says who is asking, and nothing about the person", async () => {
    await upsertTopicAction({
      qid: CAT.qid,
      // A title is only ever a value: it can't add to the question, or send it somewhere else.
      title: "Cat&action=logout|Dog#@evil.example/../",
    }).catch(() => {});
    expect(ask).toHaveBeenCalledOnce();
    const [asked, init] = ask.mock.calls[0];
    const url = new URL(asked);
    expect(url.origin + url.pathname).toBe(
      "https://en.wikipedia.org/w/api.php",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      action: "query",
      prop: "pageprops|description",
      ppprop: "wikibase_item",
      redirects: "1",
      titles: "Cat&action=logout|Dog#@evil.example/../",
      format: "json",
    });
    expect(init).toMatchObject({
      headers: {
        "User-Agent": expect.stringContaining("https://wikiplus.video"),
      },
      cache: "no-store",
      signal: expect.any(AbortSignal),
    });
    expect(init.method ?? "GET").toBe("GET");
    expect(init.body).toBeUndefined();
    expect(asked + JSON.stringify(init)).not.toMatch(/ada/i);
  });

  it("gives up after five seconds", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    await upsertTopicAction(CAT);
    expect(timeout.mock.calls).toEqual([[5000]]);
    expect(ask.mock.calls[0][1].signal).toBe(timeout.mock.results[0].value);
  });

  it("isn't asked for somebody who isn't logged in", async () => {
    currentSession = null;
    const refusal = await upsertTopicAction(CAT).catch((err) => err);
    expect(isAuthRequired(refusal)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it("isn't asked about something that can't be a topic", async () => {
    await expect(
      upsertTopicAction({ qid: "Q146|Q144", title: "Cat" }),
    ).rejects.toThrow(/Wikidata ID/);
    expect(ask).not.toHaveBeenCalled();
  });

  it("counts toward the write limit, even when nothing comes of it", async () => {
    vi.stubEnv("WRITE_RATE_LIMIT_MAX", "3");
    for (const title of ["Free gifts", "Dog", "Free gifts"])
      await upsertTopicAction({ qid: CAT.qid, title }).catch(() => {});
    const refusal = await upsertTopicAction(CAT).catch((err) => err);
    expect(isRateLimited(refusal)).toBe(true);
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("is asked no more often than the limit allows when many saves arrive at once", async () => {
    vi.stubEnv("WRITE_RATE_LIMIT_MAX", "3");
    await store().upsertTopic(CAT);
    const saves = Array.from({ length: 20 }, () =>
      upsertTopicAction({ ...CAT, title: "Dog" }).catch((err) => err),
    );
    expect((await Promise.all(saves)).filter(isRateLimited)).toHaveLength(17);
    await afterwards();
    expect(ask).toHaveBeenCalledTimes(3);
  });
});
