// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findOrCreateContributor } from "@/lib/auth/contributor";
import type { Db } from "@/lib/db/client";
import { _resetStubContributorCache } from "@/lib/db/drizzle-store";
import type { Topic } from "@/lib/data/types";
import { trustedMedia } from "@/lib/embed/clip-media";
import { makeTestDb, type TestDb } from "./helpers/pglite-db";

// What a signed-in browser can store that other readers then see (docs/specs/ux-joy-pass.md AC32, AC35),
// against the real Server Actions on in-memory Postgres.

let currentDb: Db;
let currentSession: {
  user: { contributorId: number; username: string };
} | null = null;
vi.mock("@/lib/db/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/client")>();
  return { ...actual, getDb: () => currentDb };
});
vi.mock("@/lib/auth/config", () => ({ auth: async () => currentSession }));

import {
  addClipAction,
  getTopicAction,
  listClipsAction,
  updateClipAction,
  upsertTopicAction,
} from "@/lib/server/actions";

const QID = "Q146";
let h: TestDb;

async function signInAs(username: string) {
  const { contributorId, handle } = await findOrCreateContributor(
    { subject: `sub-${username}`, username, email: null },
    h.db,
  );
  currentSession = { user: { contributorId, username: handle } };
}
beforeEach(async () => {
  _resetStubContributorCache();
  h = await makeTestDb();
  currentDb = h.db;
  await signInAs("Ada");
  await upsertTopicAction({ qid: QID, title: "Cat", description: "A pet" });
});
afterEach(async () => {
  currentSession = null;
  await h.close();
});

const EVIL = encodeURIComponent("https://evil.example/");
describe("a credit link that leads to another site by way of the platform (AC35)", () => {
  it.each([
    [
      "youtube",
      "https://www.youtube.com/watch?v=sQK3Yr4Sc_k",
      `https://www.youtube.com/redirect?q=${EVIL}`,
    ],
    [
      "instagram",
      "https://www.instagram.com/reel/C1a2b3c4d5e/",
      `https://l.instagram.com/?u=${EVIL}`,
    ],
    [
      "tiktok",
      "https://www.tiktok.com/@a/video/7242553660062944558",
      `https://www.tiktok.com/link/v2?aid=1988&target=${EVIL}`,
    ],
  ] as const)("is left out: %s", (platform, watchUrl, url) => {
    const media = trustedMedia({
      platform,
      watchUrl,
      thumbnailUrl: undefined,
      creator: { handle: "@a", name: "A", platform, url },
    });
    expect(media).not.toBeNull();
    expect(media!.creator.url).toBeUndefined();
  });
});

describe("a new clip", () => {
  it("is labeled with its platform's own name, not with words the browser sent", async () => {
    await addClipAction({
      topicQid: QID,
      platform: "youtube",
      platformLabel: "Free gifts at evil.example",
      orientation: "horizontal",
      watchUrl: "https://www.youtube.com/watch?v=sQK3Yr4Sc_k",
      embedUrl: "",
      caption: "A video",
      creator: { handle: "@a", name: "A", platform: "youtube" },
      contextNote: "A note.",
      stance: "explainer",
      accuracyFlag: "accurate",
      general: true,
    } as unknown as Parameters<typeof addClipAction>[0]);
    const [clip] = await listClipsAction(QID);
    expect(clip.platformLabel).toBe("YouTube");
  });
});

describe("text of any length", () => {
  const clip = {
    topicQid: QID,
    platform: "youtube",
    platformLabel: "YouTube",
    orientation: "horizontal",
    watchUrl: "https://www.youtube.com/watch?v=sQK3Yr4Sc_k",
    caption: "A video",
    creator: { handle: "@a", name: "A", platform: "youtube" },
    contextNote: "A note.",
    stance: "explainer",
    accuracyFlag: "accurate",
    general: true,
  };
  const send = (over: object) =>
    addClipAction({ ...clip, ...over } as unknown as Parameters<
      typeof addClipAction
    >[0]);
  // A list of one text has a length of one, and the database would store it as that text.
  const inAList = ["x".repeat(20_000)];

  it.each([
    "contextNote",
    "caption",
    "stanceModifier",
    "accuracyModifier",
    "sectionSlug",
    "sectionLabel",
    "watchUrl",
    "thumbnailUrl",
  ])("can't get in with a new clip as a list: %s", async (field) => {
    await expect(send({ [field]: inAList })).rejects.toThrow(
      `${field} is not text`,
    );
    expect(await listClipsAction(QID)).toEqual([]);
  });

  it.each(["handle", "name", "url"])(
    "can't get in with its creator either: %s",
    async (field) => {
      const creator = { ...clip.creator, [field]: inAList };
      await expect(send({ creator })).rejects.toThrow(
        `creator.${field} is not text`,
      );
      expect(await listClipsAction(QID)).toEqual([]);
    },
  );

  it.each([
    "contextNote",
    "stanceModifier",
    "accuracyModifier",
    "sectionSlug",
    "sectionLabel",
  ])("can't get in with an edit: %s", async (field) => {
    const saved = await send({});
    await expect(
      updateClipAction(saved.id, { [field]: inAList } as object),
    ).rejects.toThrow(`${field} is not text`);
    expect((await listClipsAction(QID))[0].contextNote).toBe("A note.");
  });

  it.each([
    ["none", ""],
    ["only spaces", " \n "],
  ])(
    "must be there: a clip has a note and a title, not %s",
    async (_, text) => {
      for (const field of ["contextNote", "caption"])
        await expect(send({ [field]: text })).rejects.toThrow(
          `${field} is missing`,
        );
      expect(await listClipsAction(QID)).toEqual([]);

      const saved = await send({});
      await expect(
        updateClipAction(saved.id, { contextNote: text }),
      ).rejects.toThrow("contextNote is missing");
      // An edit that isn't about the note leaves it as it is.
      await updateClipAction(saved.id, { stance: "opinion" });
      expect((await listClipsAction(QID))[0]).toMatchObject({
        contextNote: "A note.",
        stance: "opinion",
      });
    },
  );

  it.each([
    ["a list", inAList, "description is not text"],
    ["more than 5,000 letters", "x".repeat(5001), "description exceeds"],
  ])(
    "can't get in as a topic's description: %s",
    async (_, description, why) => {
      await expect(
        upsertTopicAction({
          qid: QID,
          title: "Cat",
          description: description as string,
        }),
      ).rejects.toThrow(why);
      expect((await getTopicAction(QID))?.description).toBe("A pet");
    },
  );
});

describe("a topic that others have curated", () => {
  it.each([
    ["an empty one", ""],
    ["only spaces", "  "],
    ["none", undefined],
  ])("keeps its description when somebody sends %s", async (_, description) => {
    await signInAs("Bo");
    await upsertTopicAction({ qid: QID, title: "Cat", description });
    expect((await getTopicAction(QID))?.description).toBe("A pet");
  });

  it.each([
    ["a blank one", ""],
    ["spaces", "  "],
    ["no name at all", undefined],
    ["one longer than any title on Wikipedia", "x".repeat(256)],
  ])("keeps its name when somebody sends %s", async (_, title) => {
    await signInAs("Bo");
    await expect(
      upsertTopicAction({ qid: QID, title } as Topic),
    ).rejects.toThrow(/title/);
    expect((await getTopicAction(QID))?.title).toBe("Cat");
  });

  it("gets its own name back from the page of the next reader who opens it", async () => {
    await signInAs("Bo");
    await upsertTopicAction({ qid: QID, title: "Dog" });
    await signInAs("Cy");
    await upsertTopicAction({ qid: QID, title: "Cat", description: "A pet" });
    expect(await getTopicAction(QID)).toMatchObject({
      title: "Cat",
      description: "A pet",
    });
  });

  it.each([
    ["an empty one", ""],
    ["a word", "not-a-qid"],
    ["one with a space", "Q146 "],
    ["number zero", "Q0"],
    ["one with 20,000 letters", "Q".repeat(20_000)],
    ["one with 20,000 digits", `Q${"1".repeat(20_000)}`],
  ])("can't be made under an id that isn't one: %s", async (_, qid) => {
    await expect(upsertTopicAction({ qid, title: "Cat" })).rejects.toThrow(
      /Wikidata ID/,
    );
    expect(await getTopicAction(qid)).toBeNull();
  });
});
