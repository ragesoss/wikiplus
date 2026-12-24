// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findOrCreateContributor } from "@/lib/auth/contributor";
import type { Db } from "@/lib/db/client";
import { _resetStubContributorCache } from "@/lib/db/drizzle-store";
import { trustedMedia } from "@/lib/embed/clip-media";
import { seedClips } from "@/lib/data/seed";
import type { Clip } from "@/lib/data/types";
import { makeTestDb, type TestDb } from "./helpers/pglite-db";

// What a saved clip plays, shows, and links to (docs/specs/ux-joy-pass.md AC35). Every reader's browser
// loads the picture and frames the player, so a browser that saves a clip doesn't get to choose them.

let currentDb: Db;
let currentSession: {
  user: { contributorId?: number; username?: string };
} | null = null;
vi.mock("@/lib/db/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/client")>();
  return { ...actual, getDb: () => currentDb };
});
vi.mock("@/lib/auth/config", () => ({ auth: async () => currentSession }));

import {
  addClipAction,
  listClipsAction,
  upsertTopicAction,
} from "@/lib/server/actions";

const YOUTUBE = {
  platform: "youtube",
  watchUrl: "https://www.youtube.com/watch?v=sQK3Yr4Sc_k",
  thumbnailUrl: undefined,
  creator: {
    handle: "@crashcourse",
    name: "CrashCourse",
    platform: "youtube",
    url: "https://www.youtube.com/@crashcourse",
  },
} satisfies Parameters<typeof trustedMedia>[0];

const TIKTOK = {
  platform: "tiktok",
  watchUrl: "https://www.tiktok.com/@junglygarden/video/7242553660062944558",
  thumbnailUrl: "https://p16-sign.tiktokcdn-us.com/obj/abc~tplv.image?x=1",
  creator: {
    handle: "@junglygarden",
    name: "Jungly Garden",
    platform: "tiktok",
    url: "https://www.tiktok.com/@junglygarden",
  },
} satisfies Parameters<typeof trustedMedia>[0];

describe("trustedMedia", () => {
  it("takes the player and the picture from the link", () => {
    expect(
      trustedMedia({ ...YOUTUBE, thumbnailUrl: "https://evil.example/x.gif" }),
    ).toEqual({
      platformLabel: "YouTube",
      watchUrl: YOUTUBE.watchUrl,
      embedUrl: "https://www.youtube-nocookie.com/embed/sQK3Yr4Sc_k",
      thumbnailUrl: "https://i.ytimg.com/vi/sQK3Yr4Sc_k/hqdefault.jpg",
      creator: YOUTUBE.creator,
    });
  });

  it("keeps TikTok's own picture, which its links don't give", () => {
    expect(trustedMedia(TIKTOK)).toEqual({
      platformLabel: "TikTok",
      watchUrl: TIKTOK.watchUrl,
      embedUrl: "https://www.tiktok.com/embed/v2/7242553660062944558",
      thumbnailUrl: TIKTOK.thumbnailUrl,
      creator: TIKTOK.creator,
    });
  });

  it.each([
    "https://evil.example/pixel.gif",
    "https://tiktokcdn.com.evil.example/pixel.gif",
    "https://eviltiktokcdn.com/pixel.gif",
    "https://tiktokcdn-xx.com/pixel.gif",
    "https://user@evil.example/tiktokcdn.com",
    "http://p16.tiktokcdn.com/thumb.jpg",
    "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
    "/api/auth/signout",
    "not an address",
    "",
  ])("leaves out a TikTok picture at %j", (thumbnailUrl) => {
    expect(trustedMedia({ ...TIKTOK, thumbnailUrl })).toMatchObject({
      thumbnailUrl: undefined,
    });
  });

  it.each([
    "https://evil.example/@crashcourse",
    "https://youtube.com.evil.example/@crashcourse",
    "https://notyoutube.com/@crashcourse",
    "https://www.tiktok.com/@crashcourse", // another platform's
    // On YouTube, but not a creator's page. The first two lead on to any other site.
    "https://www.youtube.com/redirect?q=https%3A%2F%2Fevil.example",
    "https://www.youtube.com/attribution_link?u=https%3A%2F%2Fevil.example",
    "https://www.youtube.com/@crashcourse/../redirect?q=https%3A%2F%2Fevil.example",
    "https://accounts.youtube.com/@crashcourse",
    "https://www.youtube.com/",
    YOUTUBE.watchUrl,
    "javascript:alert(1)",
    "//evil.example",
    "",
  ])("leaves out a credit link to %j", (url) => {
    const media = trustedMedia({
      ...YOUTUBE,
      creator: { ...YOUTUBE.creator, url },
    });
    expect(media?.creator).toEqual({ ...YOUTUBE.creator, url: undefined });
  });

  it.each([
    [YOUTUBE, "https://youtube.com/@crashcourse", ""],
    [YOUTUBE, "https://www.youtube.com/channel/UCX6b17PVsYBQ0ip5gyeme-Q", ""],
    [YOUTUBE, "https://www.youtube.com/c/crashcourse", ""],
    [YOUTUBE, "https://www.youtube.com/user/crashcourse", ""],
    [YOUTUBE, "https://www.youtube.com/@%D0%9A%D0%BE%D1%82", ""],
    [YOUTUBE, "https://www.youtube.com/@crashcourse", "?si=abc&q=evil#top"],
    [TIKTOK, "https://www.tiktok.com/@dr.christinacosta", "?lang=en"],
    [
      {
        ...YOUTUBE,
        platform: "instagram",
        watchUrl: "https://www.instagram.com/reel/C9xYz_1-Ab/",
      } as const,
      "https://www.instagram.com/tailbitpets/",
      "?utm_source=ig_embed",
    ],
  ])("links a credit to the creator's own page: %#", (video, page, rest) => {
    const media = trustedMedia({
      ...video,
      creator: { ...video.creator, url: page + rest },
    });
    expect(media?.creator.url).toBe(page);
  });

  it.each([
    ["http://www.youtube.com/watch?v=sQK3Yr4Sc_k", YOUTUBE.watchUrl],
    [
      "https://bank.example@www.youtube.com/watch?v=sQK3Yr4Sc_k",
      YOUTUBE.watchUrl,
    ],
    // The moment the video starts at is part of what the curator chose.
    [`${YOUTUBE.watchUrl}&t=30s`, `${YOUTUBE.watchUrl}&t=30s`],
  ])("saves the watch link %j as %j", (watchUrl, saved) => {
    expect(trustedMedia({ ...YOUTUBE, watchUrl })?.watchUrl).toBe(saved);
  });

  it("refuses a TikTok address that only has a video's number somewhere in it", () => {
    const watchUrl =
      "https://www.tiktok.com/link/v2/video/123?target=https%3A%2F%2Fevil.example";
    expect(trustedMedia({ ...TIKTOK, watchUrl })).toBeNull();
  });

  it.each([
    ["a page that isn't a video", "https://www.youtube.com/@crashcourse"],
    ["another site", "https://evil.example/watch?v=sQK3Yr4Sc_k"],
    ["another platform", TIKTOK.watchUrl],
    ["a script", "javascript://youtube.com/watch?v=sQK3Yr4Sc_k%0aalert(1)"],
    [
      "a video id that is a path",
      "https://youtube.com/watch?v=..%2F..%2Flogin",
    ],
    ["nothing", ""],
  ])("refuses a link that leads to %s", (_, watchUrl) => {
    expect(trustedMedia({ ...YOUTUBE, watchUrl })).toBeNull();
  });
});

describe("addClipAction", () => {
  const QID = "Q11982";
  const clip = seedClips.find((c) => c.platform === "youtube")!;
  let h: TestDb;

  beforeEach(async () => {
    _resetStubContributorCache();
    h = await makeTestDb();
    currentDb = h.db;
    const { contributorId, handle } = await findOrCreateContributor(
      { subject: "sub-ada", username: "Ada", email: null },
      h.db,
    );
    currentSession = { user: { contributorId, username: handle } };
    await upsertTopicAction({ qid: QID, title: "Photosynthesis" });
  });
  afterEach(async () => {
    currentSession = null;
    await h.close();
  });

  it("starts a clip with no votes and nothing else only the seed data has", async () => {
    const forged = {
      ...clip,
      topicQid: QID,
      upvotes: 9999,
      curatedAt: "10 years ago",
      thumbGrad: "fixed inset-0 z-50",
      creator: {
        ...clip.creator,
        avatarGrad: "fixed inset-0 z-50",
        followerCount: 10_000_000,
      },
    };
    await addClipAction(forged, true);

    const [saved] = await listClipsAction(QID);
    expect(saved.caption).toBe(clip.caption);
    expect(saved.upvotes).toBeUndefined();
    expect(saved.curatedAt).toBeUndefined();
    expect(saved.thumbGrad).toBeUndefined();
    expect(saved.creator).toEqual({
      handle: clip.creator.handle,
      name: clip.creator.name,
      platform: "youtube",
      url: clip.creator.url,
    });
  });

  it.each<[string, Partial<Clip>]>([
    ["a link to no video", { watchUrl: "https://evil.example/" }],
    ["another platform's name", { platform: "tiktok" }],
    ["a shape that doesn't exist", { orientation: "round" as "vertical" }],
    [
      "a credit as long as a book",
      { creator: { ...clip.creator, name: "x".repeat(600) } },
    ],
  ])("saves nothing with %s", async (_, wrong) => {
    await expect(
      addClipAction({ ...clip, topicQid: QID, ...wrong }, true),
    ).rejects.toThrow();
    expect(await listClipsAction(QID)).toEqual([]);
  });
});
