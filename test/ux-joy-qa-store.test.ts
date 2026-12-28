// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findOrCreateContributor } from "@/lib/auth/contributor";
import type { Db } from "@/lib/db/client";
import { _resetStubContributorCache } from "@/lib/db/drizzle-store";
import { dismissedCandidate, topic } from "@/lib/db/schema";
import { makeTestDb, type TestDb } from "./helpers/pglite-db";

// Hostile or malformed input to the two Server Actions the joy pass added (docs/specs/ux-joy-pass.md
// AC13, AC26), against the REAL actions on in-memory Postgres. Anyone can call a Server Action with any
// value, so a TypeScript type is no protection.

let currentDb: Db;
let currentSession: { user: { contributorId?: number; username?: string } } | null = null;
vi.mock("@/lib/db/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/client")>();
  return { ...actual, getDb: () => currentDb };
});
vi.mock("@/lib/auth/config", () => ({ auth: async () => currentSession }));

import {
  recordDismissalAction,
  topicPageAction,
  undoDismissalAction,
  upsertTopicAction,
} from "@/lib/server/actions";

const QID = "Q11982";
const VIDEO = { topicQid: QID, platform: "youtube", videoId: "v1" };
let h: TestDb;

async function signInAs(username: string): Promise<number> {
  const { contributorId, handle } = await findOrCreateContributor(
    { subject: `sub-${username}`, username, email: null },
    h.db
  );
  currentSession = { user: { contributorId, username: handle } };
  return contributorId;
}
const hidden = async () =>
  (await h.db.select().from(dismissedCandidate)).map((r) => [r.providerVideoId, r.contributorId]);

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

describe("undoDismissalAction with input that names no suggestion", () => {
  it.each<[string, unknown]>([
    ["nothing", undefined],
    ["null", null],
    ["an empty object", {}],
    ["no video", { topicQid: QID, platform: "youtube" }],
    ["no platform", { topicQid: QID, videoId: "v1" }],
    ["no topic", { platform: "youtube", videoId: "v1" }],
    ["a null video", { ...VIDEO, videoId: null }],
    ["a list of videos", { ...VIDEO, videoId: ["v1", "v2"] }],
    ["an object", { ...VIDEO, videoId: { ne: "" } }],
    ["a wildcard", { ...VIDEO, videoId: "%" }],
    ["SQL", { ...VIDEO, videoId: "v1' OR '1'='1" }],
    ["a NUL byte", { ...VIDEO, videoId: "v1\u0000" }],
  ])("%s removes nothing", async (_, input) => {
    await recordDismissalAction(VIDEO);
    await recordDismissalAction({ ...VIDEO, videoId: "v2" });
    const before = await hidden();
    await undoDismissalAction(input as typeof VIDEO).catch(() => {});
    expect(await hidden()).toEqual(before);
  });

  it("takes the owner from the login, never from the input", async () => {
    const ada = currentSession!.user.contributorId!;
    await recordDismissalAction(VIDEO);
    await signInAs("Mallory");
    const forged = { ...VIDEO, contributorId: ada, ownerId: ada } as typeof VIDEO;
    expect(await undoDismissalAction(forged)).toBe(false);
    expect(await hidden()).toEqual([["v1", ada]]);
  });
});

describe("topicPageAction, which anyone can call", () => {
  it.each<[string, unknown]>([
    ["nothing", undefined],
    ["null", null],
    ["an object", {}],
    ["SQL", "Q11982' OR '1'='1"],
    ["a very long string", "Q".repeat(100_000)],
  ])("%s returns no data and creates no topic", async (_, qid) => {
    await recordDismissalAction(VIDEO);
    currentSession = null;
    const page = await topicPageAction(qid as string).catch(() => null);
    if (page) expect(page).toEqual({ topic: null, clips: [], dismissedKeys: [] });
    expect(await h.db.select().from(topic)).toHaveLength(1);
  });
});
