// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findOrCreateContributor } from "@/lib/auth/contributor";
import type { Db } from "@/lib/db/client";
import { _resetStubContributorCache } from "@/lib/db/drizzle-store";
import { seedClips } from "@/lib/data/seed";
import { makeTestDb, type TestDb } from "./helpers/pglite-db";

// Server-side defects found in the review of the joy pass (docs/specs/ux-joy-pass.md). Each test states
// the rule and fails until the code follows it.

let currentDb: Db;
let currentSession: { user: { contributorId?: number; username?: string } } | null = null;
vi.mock("@/lib/db/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/client")>();
  return { ...actual, getDb: () => currentDb };
});
vi.mock("@/lib/auth/config", () => ({ auth: async () => currentSession }));

import {
  addClipAction,
  dismissedKeysAction,
  listClipsAction,
  listRecentCurationsAction,
  recordDismissalAction,
  undoDismissalAction,
  upsertTopicAction,
} from "@/lib/server/actions";

const QID = "Q11982";
let h: TestDb;

async function signInAs(username: string) {
  const { contributorId, handle } = await findOrCreateContributor(
    { subject: `sub-${username}`, username, email: null },
    h.db
  );
  currentSession = { user: { contributorId, username: handle } };
}
const youtube = (id: string) => ({
  ...seedClips.find((c) => c.platform === "youtube")!,
  topicQid: QID,
  watchUrl: `https://www.youtube.com/watch?v=${id}`,
  embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
  thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
});

beforeEach(async () => {
  _resetStubContributorCache();
  h = await makeTestDb();
  currentDb = h.db;
  await signInAs("Ada");
  await upsertTopicAction({ qid: QID, title: "Photosynthesis" });
});
afterEach(async () => {
  currentSession = null;
  await h.close();
});

describe("The feeds' second page (AC4)", () => {
  // The production driver (postgres-js) refuses a Date that Drizzle hasn't converted: the request ends
  // in ERR_INVALID_ARG_TYPE and HTTP 500. The in-memory database converts it silently, so the test looks
  // at what is sent. Typed operators (lt, eq) convert it; a bare sql`…${date}` doesn't.
  it("sends no raw Date to the database", async () => {
    for (let i = 1; i <= 3; i++) await addClipAction(youtube(`AAAAAAAAAA${i}`), true);
    const first = await listRecentCurationsAction({ limit: 2 });
    expect(first.nextCursor).not.toBeNull();

    const { $client } = h.db as unknown as { $client: { query: (...a: unknown[]) => unknown } };
    const query = vi.spyOn($client, "query");
    const second = await listRecentCurationsAction({ limit: 2, cursor: first.nextCursor! });
    expect(second.items).toHaveLength(1);
    const sent = query.mock.calls.flatMap(([, params]) => (params as unknown[]) ?? []);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((value) => value instanceof Date)).toEqual([]);
  });
});

describe("The addresses of a clip (security)", () => {
  // Every reader's browser loads the picture on page load, and frames the player on a click.
  it("can't point the picture or the player at another site", async () => {
    await addClipAction(
      {
        ...youtube("AAAAAAAAAAA"),
        thumbnailUrl: "https://tracker.example/pixel.gif",
        embedUrl: "https://evil.example/login",
      },
      true
    ).catch(() => {}); // refusing the clip is fine too
    for (const saved of await listClipsAction(QID)) {
      expect(new URL(saved.thumbnailUrl!).host).toBe("i.ytimg.com");
      expect(new URL(saved.embedUrl!).host).toBe("www.youtube-nocookie.com");
    }
  });
});

describe("Undo for Not relevant (AC13; docs/TOPIC_PAGE_DESIGN.md, 'Undo for \"Not relevant\"')", () => {
  it("leaves a suggestion hidden that someone else hid afterwards", async () => {
    const video = { topicQid: QID, platform: "youtube", videoId: "v1" };
    await recordDismissalAction(video);
    await signInAs("Grace"); // she had the page open from before
    await recordDismissalAction(video);
    await signInAs("Ada");
    expect(await undoDismissalAction(video)).toBe(false);
    expect(await dismissedKeysAction(QID)).toEqual(["youtube:v1"]);
  });
});
