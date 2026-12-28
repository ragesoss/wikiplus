// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { findOrCreateContributor } from "@/lib/auth/contributor";
import type { Db } from "@/lib/db/client";
import { _resetStubContributorCache } from "@/lib/db/drizzle-store";
import { dismissedCandidate, writeEvent } from "@/lib/db/schema";
import { seedClips } from "@/lib/data/seed";
import type { Clip } from "@/lib/data/types";
import { makeTestDb, type TestDb } from "./helpers/pglite-db";

// Undoing "Not relevant", and the topic page's one read (docs/specs/ux-joy-pass.md AC13 and AC26),
// against the REAL Server Actions on in-memory Postgres. The rule under test: only the person who hid a
// suggestion can bring it back.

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
  getTopicAction,
  listClipsAction,
  recordDismissalAction,
  topicPageAction,
  undoDismissalAction,
  upsertTopicAction,
} from "@/lib/server/actions";

const QID = "Q11982";
const VIDEO = { topicQid: QID, platform: "youtube", videoId: "v1" };
const originalMax = process.env.WRITE_RATE_LIMIT_MAX;

let h: TestDb;

async function signInAs(username: string, subject: string): Promise<number> {
  const { contributorId, handle } = await findOrCreateContributor(
    { subject, username, email: null },
    h.db
  );
  currentSession = { user: { contributorId, username: handle } };
  return contributorId;
}

const records = () => h.db.select().from(dismissedCandidate);
const events = (contributorId: number) =>
  h.db.select().from(writeEvent).where(eq(writeEvent.contributorId, contributorId));

beforeEach(async () => {
  _resetStubContributorCache();
  h = await makeTestDb();
  currentDb = h.db;
  await signInAs("Ada", "sub-ada");
  await upsertTopicAction({ qid: QID, title: "Photosynthesis" });
});

afterEach(async () => {
  if (originalMax === undefined) delete process.env.WRITE_RATE_LIMIT_MAX;
  else process.env.WRITE_RATE_LIMIT_MAX = originalMax;
  currentSession = null;
  await h.close();
});

describe("undoing 'Not relevant'", () => {
  it("removes your own record, so the suggestion is back for every reader", async () => {
    const me = currentSession!.user.contributorId!;
    await recordDismissalAction(VIDEO);
    expect(await dismissedKeysAction(QID)).toEqual(["youtube:v1"]);

    expect(await undoDismissalAction(VIDEO)).toBe(true);

    expect(await records()).toHaveLength(0);
    currentSession = null; // any other reader, signed out
    expect(await dismissedKeysAction(QID)).toEqual([]);
    expect((await events(me)).map((e) => e.kind)).toEqual(["upsert", "dismiss", "undismiss"]);
  });

  it("leaves someone else's record alone and says the suggestion is still hidden", async () => {
    await recordDismissalAction(VIDEO);
    await signInAs("Grace", "sub-grace");
    await recordDismissalAction(VIDEO); // still one record, but it is no longer Ada's alone

    expect(await undoDismissalAction(VIDEO)).toBe(false);

    const rows = await records();
    expect(rows).toHaveLength(1);
    expect(await dismissedKeysAction(QID)).toEqual(["youtube:v1"]);
  });

  it("still works after you hid the same suggestion twice", async () => {
    await recordDismissalAction(VIDEO);
    await recordDismissalAction(VIDEO); // from another tab
    expect(await undoDismissalAction(VIDEO)).toBe(true);
    expect(await records()).toHaveLength(0);
  });

  it.each<[string, unknown]>([
    ["no video", { topicQid: QID, platform: "youtube" }],
    ["an empty video", { ...VIDEO, videoId: "" }],
    ["a video that isn't text", { ...VIDEO, videoId: { v: 1 } }],
    ["a video as long as a book", { ...VIDEO, videoId: "v".repeat(600) }],
    ["a platform we don't know", { ...VIDEO, platform: "myspace" }],
    ["no topic", { platform: "youtube", videoId: "v1" }],
  ])("a dismissal that names %s is refused", async (_, input) => {
    await expect(recordDismissalAction(input as typeof VIDEO)).rejects.toThrow();
    await expect(undoDismissalAction(input as typeof VIDEO)).rejects.toThrow();
    expect(await records()).toHaveLength(0);
  });

  it("touches only the named suggestion, on the named topic", async () => {
    await upsertTopicAction({ qid: "Q146", title: "Cat" });
    await recordDismissalAction(VIDEO);
    await recordDismissalAction({ ...VIDEO, videoId: "v2" });
    await recordDismissalAction({ ...VIDEO, platform: "tiktok" });
    await recordDismissalAction({ ...VIDEO, topicQid: "Q146" });

    await undoDismissalAction(VIDEO);

    expect((await dismissedKeysAction(QID)).sort()).toEqual(["tiktok:v1", "youtube:v2"]);
    expect(await dismissedKeysAction("Q146")).toEqual(["youtube:v1"]);
  });

  it("is harmless when repeated, and on a topic nobody has added", async () => {
    await recordDismissalAction(VIDEO);
    expect(await undoDismissalAction(VIDEO)).toBe(true);
    expect(await undoDismissalAction(VIDEO)).toBe(true);
    expect(await undoDismissalAction({ ...VIDEO, topicQid: "Q-unknown" })).toBe(true);
  });

  it("refuses a signed-out caller and changes nothing", async () => {
    await recordDismissalAction(VIDEO);
    currentSession = null;

    await expect(undoDismissalAction(VIDEO)).rejects.toThrow(/AUTH_REQUIRED/);

    expect(await records()).toHaveLength(1);
  });

  it("refuses a caller over the write limit and changes nothing", async () => {
    const me = currentSession!.user.contributorId!;
    await recordDismissalAction(VIDEO);
    const before = (await events(me)).length;
    process.env.WRITE_RATE_LIMIT_MAX = String(before);

    await expect(undoDismissalAction(VIDEO)).rejects.toThrow(/RATE_LIMITED/);

    expect(await records()).toHaveLength(1);
    expect(await events(me)).toHaveLength(before);
  });
});

describe("the topic page's one read", () => {
  it("returns exactly what the separate reads return, to a signed-out reader", async () => {
    await addClipAction({ ...(seedClips[0] as Omit<Clip, "id" | "createdAt">), topicQid: QID }, true);
    await recordDismissalAction(VIDEO);
    currentSession = null;

    const page = await topicPageAction(QID);

    expect(page).toEqual({
      topic: await getTopicAction(QID),
      clips: await listClipsAction(QID),
      dismissedKeys: await dismissedKeysAction(QID),
    });
    expect(page.topic?.title).toBe("Photosynthesis");
    expect(page.clips).toHaveLength(1);
    expect(page.dismissedKeys).toEqual(["youtube:v1"]);
  });

  it("is empty for a topic nobody has added", async () => {
    expect(await topicPageAction("Q-unknown")).toEqual({ topic: null, clips: [], dismissedKeys: [] });
  });
});
