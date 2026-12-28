import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as nextAuth from "next-auth/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppMessage } from "@/components/chrome/AppMessage";
import { ArticleHtml, ArticleSections } from "@/components/topic/ArticleBody";
import {
  StatusMessage,
  useStatusMessage,
  DONE_MS,
} from "@/components/topic/StatusMessage";
import { quoted } from "@/components/topic/useSaveReport";
import { SearchesUsedUpError } from "@/lib/candidates/types";
import type { Candidate, Clip } from "@/lib/data/types";
import type { FullArticle } from "@/lib/wiki/article";

// The Topic page after the joy pass (docs/specs/ux-joy-pass.md): one status message (AC11, AC12), Undo
// for "Not relevant" (AC13), a failed read that can be tried again (AC14), the phone player's vote (AC17),
// focus that keeps the reader's place (AC25), one request for the topic's data (AC26), an article that
// stays put (AC27), what the page says when there are no videos or no Wikipedia (AC8, AC30), a page that
// can be looked at without being saved (AC32), and names that contain the words shown (AC33).

const QID = "Q189603";
const VIEWER = 1;

const candidate = (
  id: string,
  caption: string,
  sectionSlug?: string,
): Candidate => ({
  id: `cand_${id}`,
  topicQid: QID,
  platform: "youtube",
  platformLabel: "YouTube",
  orientation: "horizontal",
  watchUrl: `https://www.youtube.com/watch?v=${id}`,
  embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
  thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  caption,
  creator: {
    handle: "@maker",
    name: "Maker",
    platform: "youtube",
    url: "https://youtube.com/@maker",
  },
  vetted: false,
  source: "YouTube",
  matchReason: "Mentions it",
  general: !sectionSlug,
  sectionSlug,
  sectionLabel: sectionSlug && "Glycolysis",
});

const clip = (id: string, caption: string, over: Partial<Clip> = {}): Clip => ({
  id,
  topicQid: QID,
  platform: "youtube",
  platformLabel: "YouTube",
  orientation: "horizontal",
  watchUrl: `https://www.youtube.com/watch?v=${id}`,
  embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
  caption,
  creator: {
    handle: "@maker",
    name: "Maker",
    platform: "youtube",
    url: "https://youtube.com/@maker",
  },
  contextNote: "A clear, careful overview.",
  stance: "explainer",
  accuracyFlag: "accurate",
  general: false,
  sectionSlug: "glycolysis",
  sectionLabel: "Glycolysis",
  curatedBy: "TestCurator",
  curatorId: VIEWER,
  upvotes: 3,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

const article: FullArticle = {
  title: "Cellular respiration",
  displayTitle: "Cellular respiration",
  url: "https://en.wikipedia.org/wiki/Cellular_respiration",
  styleCss: "",
  lead: {
    title: "Cellular respiration",
    url: "https://en.wikipedia.org/wiki/Cellular_respiration",
    leadHtml: "<p>The lead paragraph.</p>",
  },
  sections: [
    { slug: "glycolysis", title: "Glycolysis", level: 2, html: "<p>Body.</p>" },
  ],
};

// The store, call by call. Each test sets only what it needs.
const store = vi.hoisted(() => ({
  getTopicPage: vi.fn(),
  getTopic: vi.fn(),
  getTopicByTitle: vi.fn(),
  listClips: vi.fn(),
  listCandidates: vi.fn(),
  suggestCandidates: vi.fn(),
  upsertTopic: vi.fn(),
  votedClipIds: vi.fn(),
  isWatching: vi.fn(),
  addWatch: vi.fn(),
  toggleUpvote: vi.fn(),
  recordDismissal: vi.fn(),
  undoDismissal: vi.fn(),
  setTopicClosedToSuggestions: vi.fn(),
  setTopicHero: vi.fn(),
  addClip: vi.fn(),
  updateClip: vi.fn(),
  deleteClip: vi.fn(),
}));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
// The address, and what Wikipedia answers. Reset before each test.
const address = vi.hoisted(() => ({ pathname: "", search: "" }));
const wikipedia = vi.hoisted(() => ({
  qidToTitle: vi.fn(),
  titleToQid: vi.fn(),
  resolvePage: vi.fn(),
  fetchFullArticle: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(address.search),
  usePathname: () => address.pathname,
  useRouter: () => router,
}));
vi.mock("@/lib/wiki/article", () => wikipedia);
vi.mock("@/lib/data", async () => {
  const { buildDataMock } = await import("./helpers/data-mock");
  return { ...buildDataMock(), store };
});

import { TopicView } from "@/app/topic/TopicView";
import { AuthRequiredError } from "@/lib/auth/require-session";
import { RateLimitedError } from "@/lib/auth/rate-limit";

const topic = { qid: QID, title: "Cellular respiration" };
const FIRST = candidate("AAAAAAAAAAA", "First suggestion");
const SECOND = candidate("BBBBBBBBBBB", "Second suggestion");
const THIRD = candidate("CCCCCCCCCCC", "Third suggestion");

function onPage(
  clips: Clip[],
  candidates: Candidate[] = [],
  dismissedKeys: string[] = [],
) {
  store.getTopicPage.mockResolvedValue({ topic, clips, dismissedKeys });
  store.listCandidates.mockResolvedValue(candidates);
}

beforeEach(() => {
  for (const call of Object.values(store)) call.mockReset();
  store.getTopic.mockResolvedValue(topic);
  store.getTopicByTitle.mockResolvedValue(topic);
  store.suggestCandidates.mockResolvedValue([]);
  store.upsertTopic.mockResolvedValue(topic);
  store.votedClipIds.mockResolvedValue([]);
  store.isWatching.mockResolvedValue(false);
  store.recordDismissal.mockResolvedValue(undefined);
  onPage([], [FIRST, SECOND, THIRD]);

  address.pathname = "/topic/";
  address.search = `qid=${QID}`;
  for (const call of Object.values(wikipedia)) call.mockReset();
  wikipedia.qidToTitle.mockResolvedValue("Cellular respiration");
  wikipedia.titleToQid.mockResolvedValue(QID);
  wikipedia.resolvePage.mockResolvedValue({
    canonicalTitle: "Cellular respiration",
    displayTitle: "Cellular respiration",
    qid: QID,
  });
  wikipedia.fetchFullArticle.mockResolvedValue(article);
});
afterEach(() => vi.unstubAllEnvs());

/** Nobody is signed in. */
const signedOut = () =>
  vi.spyOn(nextAuth, "useSession").mockReturnValue({
    data: null,
    status: "unauthenticated",
    update: vi.fn(),
  } as unknown as ReturnType<typeof nextAuth.useSession>);

/** A window at least 1024px wide, where players dock beside the article. */
const wideWindow = () =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query.includes("min-width"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );

// jsdom has no PointerEvent, so events would arrive without their `pointerType`.
window.PointerEvent ??= class extends MouseEvent {
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "";
  }
} as unknown as typeof PointerEvent;

const message = () => screen.findByRole("region", { name: "Status message" });
const play = (caption: string) =>
  screen.findByRole("button", { name: `Play: ${caption}` });
const captions = () =>
  screen
    .queryAllByRole("button", { name: /^Play: / })
    .map((b) => b.getAttribute("aria-label")!.slice(6));
const notRelevant = async (caption: string) =>
  userEvent.click(
    await screen.findByRole("button", {
      name: `Dismiss as not relevant: ${caption}`,
    }),
  );

describe("One message, where the reader is (AC11, AC12)", () => {
  it("says what failed, in words, and puts the vote back", async () => {
    onPage([clip("1", "A clip")]);
    store.toggleUpvote.mockRejectedValue(new Error("db down"));
    render(<TopicView />);
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Upvote this clip — 3 upvotes",
      }),
    );

    expect(within(await message()).getByRole("status")).toHaveTextContent(
      "Problem: Couldn't record your upvote — please try again.",
    );
    expect(
      screen.getByRole("button", { name: "Upvote this clip — 3 upvotes" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("says the write limit calmly, as a notice", async () => {
    store.recordDismissal.mockRejectedValue(new RateLimitedError());
    render(<TopicView />);
    await notRelevant("First suggestion");
    expect(await message()).toHaveAttribute("data-kind", "notice");
    expect(await message()).toHaveTextContent(/a bit too fast/);
  });

  it("opens the login prompt for an expired session, with no message on top", async () => {
    store.recordDismissal.mockRejectedValue(new AuthRequiredError());
    render(<TopicView />);
    await notRelevant("First suggestion");
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      /your session ended/i,
    );
    expect(screen.queryByRole("region", { name: "Status message" })).toBeNull();
    expect(captions()).toContain("First suggestion");
  });

  it("takes a failure away when the next try starts", async () => {
    onPage([clip("1", "A clip")]);
    store.toggleUpvote.mockRejectedValueOnce(new Error("db down"));
    store.toggleUpvote.mockResolvedValueOnce({ voted: true, count: 4 });
    render(<TopicView />);
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Upvote this clip — 3 upvotes",
      }),
    );
    await message();
    await userEvent.click(
      screen.getByRole("button", { name: "Upvote this clip — 3 upvotes" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "Status message" }),
      ).toBeNull(),
    );
  });

  it("confirms a delete, and moves on to the next card", async () => {
    onPage([clip("1", "Mine"), clip("2", "The next one")]);
    store.deleteClip.mockResolvedValue(undefined);
    render(<TopicView />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete your curation: Mine" }),
    );
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: /^Delete/,
      }),
    );

    expect(await message()).toHaveTextContent(
      "Deleted. Your curation is off this topic.",
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Play: The next one" }),
      ).toHaveFocus(),
    );
  });

  it("confirms an edit", async () => {
    const mine = clip("1", "Mine");
    onPage([mine]);
    store.updateClip.mockResolvedValue({ ...mine, stance: "opinion" });
    render(<TopicView />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Edit your curation: Mine" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Edit curation" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: /save/i }),
    );
    expect(await message()).toHaveTextContent("Saved. Your changes are live.");
  });

  it("confirms a published note, and moves on to the next suggestion", async () => {
    store.addClip.mockResolvedValue(
      clip("9", "First suggestion", { general: true }),
    );
    render(<TopicView />);
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Curate this clip: First suggestion",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(
      within(dialog).getByRole("textbox", { name: /note/i }),
      "Clear and accurate, start to end.",
    );
    for (const box of within(dialog).queryAllByRole("checkbox"))
      await userEvent.click(box);
    for (const name of [/^explainer/i, /^accurate/i]) {
      const option = within(dialog).queryByRole("radio", { name });
      if (option) await userEvent.click(option);
    }
    await userEvent.click(
      within(dialog).getByRole("button", { name: /publish/i }),
    );
    expect(await message()).toHaveTextContent(
      "Published. Your note is now live on this topic.",
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Play: Second suggestion" }),
      ).toHaveFocus(),
    );
  });
});

describe("Undo for Not relevant (AC13)", () => {
  it("puts the suggestion back where it was, and removes the saved record", async () => {
    store.undoDismissal.mockResolvedValue(true);
    render(<TopicView />);
    await notRelevant("Second suggestion");
    expect(captions()).toEqual(["First suggestion", "Third suggestion"]);
    expect(await message()).toHaveTextContent(
      "Hidden for everyone as not relevant.",
    );

    await userEvent.click(
      within(await message()).getByRole("button", { name: "Undo" }),
    );
    expect(captions()).toEqual([
      "First suggestion",
      "Second suggestion",
      "Third suggestion",
    ]);
    expect(store.undoDismissal).toHaveBeenCalledTimes(1);
    expect(store.undoDismissal).toHaveBeenCalledWith({
      topicQid: QID,
      platform: "youtube",
      videoId: "BBBBBBBBBBB",
    });
    expect(
      await screen.findByText("Restored. It's back in the suggestions."),
    ).toBeInTheDocument();
  });

  it("offers Undo only once the dismissal is saved", async () => {
    let save!: () => void;
    store.recordDismissal.mockReturnValue(
      new Promise<void>((done) => (save = done)),
    );
    render(<TopicView />);
    await notRelevant("First suggestion");
    expect(captions()).not.toContain("First suggestion");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    await act(async () => save());
    expect(
      await screen.findByRole("button", { name: "Undo" }),
    ).toBeInTheDocument();
  });

  it("can't be pressed twice while it is being saved", async () => {
    store.undoDismissal.mockReturnValue(new Promise(() => {}));
    render(<TopicView />);
    await notRelevant("First suggestion");
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    const busy = screen.getByRole("button", { name: "Undoing…" });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(busy);
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(store.undoDismissal).toHaveBeenCalledOnce();
  });

  it("hides the suggestion again, and says why, when someone else also hid it", async () => {
    store.undoDismissal.mockResolvedValue(false);
    render(<TopicView />);
    await notRelevant("First suggestion");
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(
      await screen.findByText(
        "Someone else also marked this as not relevant, so it stays hidden.",
      ),
    ).toBeInTheDocument();
    expect(captions()).toEqual(["Second suggestion", "Third suggestion"]);
  });

  it("hides the suggestion again and keeps Undo when the undo can't be saved", async () => {
    store.undoDismissal
      .mockRejectedValueOnce(new Error("db down"))
      .mockResolvedValueOnce(true);
    render(<TopicView />);
    await notRelevant("First suggestion");
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(
      await screen.findByText("Couldn't undo that — please try again."),
    ).toBeInTheDocument();
    expect(captions()).not.toContain("First suggestion");

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(
      await screen.findByText("Restored. It's back in the suggestions."),
    ).toBeInTheDocument();
    expect(captions()).toContain("First suggestion");
  });

  it("works with Ctrl+Z from anywhere on the page, but not from a text field", async () => {
    store.undoDismissal.mockResolvedValue(true);
    render(<TopicView />);
    await notRelevant("First suggestion");
    await screen.findByRole("button", { name: "Undo" });

    const field = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(field, { key: "z", ctrlKey: true });
    expect(store.undoDismissal).not.toHaveBeenCalled();
    field.remove();

    fireEvent.keyDown(document.activeElement!, { key: "z", ctrlKey: true });
    expect(store.undoDismissal).toHaveBeenCalledOnce();
  });

  it("shows nothing to undo when hiding it failed", async () => {
    store.recordDismissal.mockRejectedValue(new Error("db down"));
    render(<TopicView />);
    await notRelevant("First suggestion");
    expect(await message()).toHaveTextContent(
      "Couldn't dismiss that — please try again.",
    );
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expect(captions()).toContain("First suggestion");
  });
});

describe("Keeping the reader's place (AC25)", () => {
  it("moves on to the next card in the band, and to the one before after the last", async () => {
    render(<TopicView />);
    await notRelevant("Second suggestion");
    expect(await play("Third suggestion")).toHaveFocus();
    await notRelevant("Third suggestion");
    expect(await play("First suggestion")).toHaveFocus();
    await notRelevant("First suggestion");
    expect(document.querySelector("#general-band h2")).toHaveFocus();
  });

  it("stays in the side column when a side-column card goes", async () => {
    onPage(
      [],
      [
        FIRST,
        candidate("DDDDDDDDDDD", "Column one", "glycolysis"),
        candidate("EEEEEEEEEEE", "Column two", "glycolysis"),
      ],
    );
    render(<TopicView />);
    await notRelevant("Column one");
    expect(await play("Column two")).toHaveFocus();
    // The last one: not the band's tile, which comes earlier in the page.
    await notRelevant("Column two");
    expect(document.querySelector("#general-band h2")).toHaveFocus();
  });

  it("gives focus back to the video that opened the player, without scrolling", async () => {
    render(<TopicView />);
    wideWindow();
    const opener = await play("Second suggestion");
    await userEvent.click(opener);
    const close = await screen.findByRole("button", {
      name: "Close video preview",
    });
    const focus = vi.spyOn(opener, "focus");
    await userEvent.click(close);
    expect(opener).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});

describe("A button that saves (AC25)", () => {
  const button = (name: string | RegExp) =>
    screen.findByRole("button", { name });
  /** The next save waits until it is told how it went. */
  function pending(call: ReturnType<typeof vi.fn>) {
    let end!: { ok: (value?: unknown) => void; fail: () => void };
    call.mockReturnValue(
      new Promise((resolve, reject) => {
        end = { ok: resolve, fail: () => reject(new Error("offline")) };
      }),
    );
    return (how: "ok" | "fail", value?: unknown) =>
      act(async () => (how === "ok" ? end.ok(value) : end.fail()));
  }

  it("keeps the focus and says what it is doing: Watch", async () => {
    render(<TopicView />);
    const watch = await button(/^Watch topic/);
    const finish = pending(store.addWatch);
    await userEvent.click(watch);
    expect(watch).toHaveAccessibleName("Adding…");
    expect(watch).toHaveFocus();
    await userEvent.keyboard("{Enter}"); // a second press does nothing
    await finish("ok");
    expect(watch).toHaveAccessibleName(/^Watching/);
    expect(watch).toHaveFocus();
    expect(store.addWatch).toHaveBeenCalledTimes(1);
  });

  it("keeps the focus and says what it is doing: Mark topic complete", async () => {
    render(<TopicView />);
    const mark = await button(/^Mark topic complete/);
    const marked = pending(store.setTopicClosedToSuggestions);
    await userEvent.click(mark);
    expect(mark).toHaveAccessibleName("Marking…");
    await marked("ok", { ...topic, closedToSuggestions: true });
    expect(mark).toHaveAccessibleName(/^Reopen to suggestions/);

    const reopened = pending(store.setTopicClosedToSuggestions);
    await userEvent.click(mark);
    expect(mark).toHaveAccessibleName("Reopening…");
    await reopened("fail");
    expect(mark).toHaveAccessibleName(/^Reopen to suggestions/);
    expect(mark).toHaveFocus();
  });

  it("says the right word on a topic that has no record yet", async () => {
    store.getTopicPage.mockResolvedValue({
      topic: null,
      clips: [],
      dismissedKeys: [],
    });
    store.upsertTopic.mockRejectedValueOnce(new Error("offline"));
    render(<TopicView />);
    const mark = await button(/^Mark topic complete/);
    await act(async () => {});
    const marked = pending(store.setTopicClosedToSuggestions);
    await userEvent.click(mark);
    expect(mark).toHaveAccessibleName("Marking…");
    await marked("fail");
    expect(mark).toHaveAccessibleName(/^Mark topic complete/);
  });

  it("goes along with a video that becomes the hero or stops being it, and comes back if that fails", async () => {
    const general = { general: true, sectionSlug: undefined };
    onPage([clip("1", "One", general), clip("2", "Two", general)]);
    render(<TopicView />);

    let finish = pending(store.setTopicHero);
    await userEvent.click(await button("Make hero: Two"));
    expect(await button("Setting…")).toHaveFocus();
    expect(await button("Make hero: One")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await finish("ok", { ...topic, heroClipId: "2" });
    expect(await button("Unmark hero: Two")).toHaveFocus();

    finish = pending(store.setTopicHero);
    await userEvent.click(await button("Unmark hero: Two"));
    expect(await button("Clearing…")).toHaveFocus();
    await finish("fail");
    expect(await button("Unmark hero: Two")).toHaveFocus();
    expect(await message()).toHaveTextContent(/Couldn't clear the hero video/);
  });

  it("leaves the focus alone when the reader has moved on", async () => {
    const general = { general: true, sectionSlug: undefined };
    onPage([clip("1", "One", general), clip("2", "Two", general)]);
    render(<TopicView />);
    const finish = pending(store.setTopicHero);
    await userEvent.click(await button("Make hero: Two"));
    const one = await play("One");
    one.focus();
    await finish("fail");
    await button("Make hero: Two");
    expect(one).toHaveFocus();
  });
});

describe("The topic's data (AC14, AC26)", () => {
  it("comes from one request", async () => {
    onPage([clip("1", "A clip")]);
    render(<TopicView />);
    await play("A clip");
    expect(store.getTopicPage).toHaveBeenCalledTimes(1);
    expect(store.getTopicPage).toHaveBeenCalledWith(QID);
    expect(store.listClips).not.toHaveBeenCalled();
  });

  it("keeps hidden suggestions hidden", async () => {
    onPage([], [FIRST, SECOND], ["youtube:AAAAAAAAAAA"]);
    render(<TopicView />);
    await play("Second suggestion");
    expect(captions()).toEqual(["Second suggestion"]);
  });

  it("can be tried again when it fails, with the article left alone", async () => {
    store.getTopicPage.mockRejectedValueOnce(new Error("db down"));
    store.getTopicPage.mockResolvedValueOnce({
      topic,
      clips: [clip("1", "A clip")],
      dismissedKeys: [],
    });
    store.listCandidates.mockResolvedValue([]);
    render(<TopicView />);
    const FAILED = "Couldn't load curated videos. The article is unaffected.";
    // Said once, in the overview card. Nothing claims the topic has no videos.
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(document.querySelector("#general-band")).toBeNull();
    expect(screen.queryByText(/No videos/)).toBeNull();
    const lead = await screen.findByText("The lead paragraph.");

    const again = screen.getByRole("button", { name: "Try again" });
    await userEvent.click(again);
    expect(await play("A clip")).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.getByText("The lead paragraph.")).toBe(lead);
    // The button is gone, so focus is on what it brought back.
    expect(again).not.toBeInTheDocument();
    expect(document.querySelector("#general-band h2")).toHaveFocus();
  });

  it("keeps the button in place, focused, while it tries and when it fails again", async () => {
    store.listCandidates.mockResolvedValue([]);
    let fail!: (reason: unknown) => void;
    store.getTopicPage
      .mockReset()
      .mockRejectedValueOnce(new Error("DB down"))
      .mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    render(<TopicView />);
    const again = await screen.findByRole("button", { name: "Try again" });
    await userEvent.click(again);
    expect(screen.getByText("Loading curated videos…")).toBeInTheDocument();
    await userEvent.click(again);
    expect(store.getTopicPage).toHaveBeenCalledTimes(2);
    await act(async () => fail(new Error("DB down")));
    expect(
      screen.getByText(/Couldn't load curated videos/),
    ).toBeInTheDocument();
    expect(again).toHaveFocus();
  });
});

describe("A save that fails after its window closed (AC11, AC28)", () => {
  /** Publishes the first suggestion, closes the window mid-save, then lets the save fail. */
  async function publishCloseAndFailWith(error: unknown) {
    onPage([], [FIRST]);
    let fail!: (reason: unknown) => void;
    store.addClip.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    render(<TopicView />);
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Curate this clip: First suggestion",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "A note.");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(
      screen.getByRole("button", { name: /Publish curation/ }),
    );
    await userEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => fail(error));
  }

  it("is said on the page", async () => {
    await publishCloseAndFailWith(new Error("DB down"));
    expect(await message()).toHaveTextContent(
      "Couldn't publish “First suggestion”. Your note wasn't saved.",
    );
  });

  /** Writes a note on a suggestion and presses Publish. */
  async function publishNote(caption: string) {
    await userEvent.click(
      screen.getByRole("button", { name: `Curate this clip: ${caption}` }),
    );
    await userEvent.type(screen.getByRole("textbox"), "A note.");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(
      screen.getByRole("button", { name: /Publish curation/ }),
    );
  }

  it("is back after the next note is published, until the reader closes it (AC40)", async () => {
    onPage([], [FIRST, SECOND]);
    let failFirst!: (reason: unknown) => void;
    store.addClip
      .mockReturnValueOnce(new Promise((_, reject) => (failFirst = reject)))
      .mockResolvedValueOnce(clip("9", "Second suggestion", { general: true }));
    render(<TopicView />);
    await play("First suggestion");
    await publishNote("First suggestion");
    await userEvent.click(screen.getByText("Cancel"));
    // The first save fails while the second note is being written, and that one goes through.
    await userEvent.click(
      screen.getByRole("button", {
        name: "Curate this clip: Second suggestion",
      }),
    );
    await act(async () => failFirst(new Error("DB down")));
    const lost = "Couldn't publish “First suggestion”. Your note wasn't saved.";
    expect(await message()).toHaveTextContent(lost);
    await userEvent.click(screen.getByText("Cancel"));
    await publishNote("Second suggestion");
    expect(await message()).toHaveTextContent("Published.");
    expect(await message()).not.toHaveTextContent(lost);

    await userEvent.click(
      screen.getByRole("button", { name: "Dismiss message" }),
    );
    expect(await message()).toHaveTextContent(`Problem: ${lost}`);
    await userEvent.click(
      screen.getByRole("button", { name: "Dismiss message" }),
    );
    expect(screen.queryByRole("region", { name: "Status message" })).toBeNull();
  });

  it("stays while the reader does something else on the page (AC40)", async () => {
    onPage([clip("1", "A clip")], [FIRST, SECOND]);
    store.toggleUpvote.mockResolvedValue({ voted: true, count: 4 });
    store.undoDismissal.mockResolvedValue(true);
    let fail!: (reason: unknown) => void;
    store.addClip.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    render(<TopicView />);
    await play("First suggestion");
    await publishNote("First suggestion");
    await userEvent.click(screen.getByText("Cancel"));
    await act(async () => fail(new RateLimitedError()));
    const lost = "Your note on “First suggestion” wasn't saved.";
    expect(await message()).toHaveTextContent(lost);

    // A vote takes stale failures away, and hiding a suggestion takes any message away. Not this one.
    await userEvent.click(screen.getByRole("button", { name: /^Upvote/ }));
    expect(await message()).toHaveTextContent(lost);
    await notRelevant("Second suggestion");
    await screen.findByRole("button", { name: "Undo" });
    await userEvent.click(
      screen.getByRole("button", { name: "Dismiss message" }),
    );
    expect(await message()).toHaveTextContent(lost);
  });

  it("isn't closed by the second click of a double click that closed the message on top of it (AC40)", async () => {
    onPage([], [FIRST, SECOND]);
    let fail!: (reason: unknown) => void;
    store.addClip.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    render(<TopicView />);
    await play("First suggestion");
    await publishNote("First suggestion");
    await userEvent.click(screen.getByText("Cancel"));
    await act(async () => fail(new Error("DB down")));
    await notRelevant("Second suggestion");
    await screen.findByRole("button", { name: "Undo" });
    await userEvent.dblClick(
      screen.getByRole("button", { name: "Dismiss message" }),
    );
    expect(await message()).toHaveTextContent(
      "Couldn't publish “First suggestion”. Your note wasn't saved.",
    );
  });

  it("quotes a long title only in part", () => {
    expect(quoted(" Short ")).toBe("“Short”");
    expect(quoted("a".repeat(60))).toBe(`“${"a".repeat(60)}”`);
    const long = quoted(`${"Word ".repeat(12)}and more`);
    expect(long).toBe(`“${"Word ".repeat(12).trimEnd()}…”`);
    expect([...quoted("🌱".repeat(90))]).toHaveLength(62);
  });

  it("opens the login prompt when the login ran out, and says what is lost", async () => {
    await publishCloseAndFailWith({ digest: "AUTH_REQUIRED" });
    expect(
      await screen.findByRole("dialog", { name: "Log in again" }),
    ).toHaveTextContent("so your note on “First suggestion” wasn't saved.");
  });

  it("stays in the login prompt, whatever else the login takes with it (AC40)", async () => {
    onPage([clip("1", "A clip")], [FIRST, SECOND]);
    const fail: ((reason: unknown) => void)[] = [];
    const underway = () => new Promise((_, reject) => void fail.push(reject));
    store.addClip.mockImplementation(underway);
    store.toggleUpvote.mockImplementation(underway);
    render(<TopicView />);
    await play("First suggestion");
    await publishNote("First suggestion");
    await userEvent.click(screen.getByText("Cancel"));
    await userEvent.click(screen.getByRole("button", { name: /^Upvote/ }));
    await publishNote("Second suggestion");
    await userEvent.click(screen.getByText("Cancel"));
    const [first, vote, second] = fail.map(
      (reject) => () => act(async () => reject({ digest: "AUTH_REQUIRED" })),
    );

    await first();
    const prompt = await screen.findByRole("dialog", { name: "Log in again" });
    const lost =
      "Your session ended, so your note on “First suggestion” wasn't saved";
    expect(prompt).toHaveTextContent(`${lost}. Log in,`);
    await vote();
    expect(prompt).toHaveTextContent(`${lost}. Log in,`);
    await second();
    expect(prompt).toHaveTextContent(
      `${lost}, and your note on “Second suggestion” wasn't saved. Log in,`,
    );
    // Closed, and with it what it said.
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is said over a note that is being written, and is still there after that one (AC40)", async () => {
    onPage([], [FIRST, SECOND]);
    let fail!: (reason: unknown) => void;
    store.addClip
      .mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
      .mockResolvedValueOnce(clip("9", "Second suggestion", { general: true }));
    render(<TopicView />);
    await play("First suggestion");
    await publishNote("First suggestion");
    await userEvent.click(screen.getByText("Cancel"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "Curate this clip: Second suggestion",
      }),
    );
    await act(async () => fail({ digest: "AUTH_REQUIRED" }));
    const lost = "your note on “First suggestion” wasn't saved";
    expect(await message()).toHaveTextContent(lost);
    await userEvent.click(screen.getByText("Cancel"));
    await publishNote("Second suggestion");
    expect(await message()).toHaveTextContent("Published.");
    await userEvent.click(
      screen.getByRole("button", { name: "Dismiss message" }),
    );
    expect(await message()).toHaveTextContent(lost);
  });

  describe("after the reader has left the page (AC40)", () => {
    const LOST = "Couldn't publish “First suggestion”. Your note wasn't saved.";
    const messages = () =>
      screen.queryAllByRole("region", { name: "Status message" });
    const dismiss = () =>
      userEvent.click(screen.getByRole("button", { name: "Dismiss message" }));

    /** A page without a status message of its own. */
    const plainPage = (name: string) => (
      <main key={name} id="main-content" tabIndex={-1}>
        {name}
      </main>
    );
    /** The app, open on a topic. */
    async function openTopic() {
      const app = (page: ReactNode) => (
        <>
          {page}
          <AppMessage />
        </>
      );
      onPage([clip("1", "A clip")], [FIRST, SECOND]);
      const { rerender } = render(app(<TopicView key="first" />));
      await play("First suggestion");
      return (page: ReactNode) => rerender(app(page));
    }
    /** Starts a save that ends when the test says how. */
    function underway(call: (typeof store)[keyof typeof store]) {
      let succeed!: (saved: unknown) => void;
      let fail!: (reason: unknown) => void;
      call.mockReturnValueOnce(
        new Promise((...ends) => ([succeed, fail] = ends)),
      );
      return {
        succeed: (saved: unknown) => act(async () => succeed(saved)),
        fail: (reason: unknown) => act(async () => fail(reason)),
      };
    }

    it("is said on the page they are on by then, and on the next ones, until they close it", async () => {
      const goTo = await openTopic();
      const save = underway(store.addClip);
      await publishNote("First suggestion");
      await userEvent.click(screen.getByText("Cancel"));
      goTo(plainPage("home"));
      // There from the start, so a screen reader hears what comes up in it.
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
      await save.fail(new Error("DB down"));
      expect(screen.getByRole("status")).toHaveTextContent(`Problem: ${LOST}`);

      goTo(plainPage("recent"));
      expect(await message()).toHaveTextContent(LOST);
      // A topic shows it in its own message: there is never more than one.
      goTo(<TopicView key="second" />);
      await play("First suggestion");
      expect(messages()).toHaveLength(1);
      expect(await message()).toHaveTextContent(LOST);

      goTo(plainPage("about"));
      await dismiss();
      expect(messages()).toEqual([]);
      goTo(<TopicView key="third" />);
      await play("First suggestion");
      expect(messages()).toEqual([]);
    });

    it("is said when they left with the window still open, too", async () => {
      const goTo = await openTopic();
      const save = underway(store.addClip);
      await publishNote("First suggestion");
      goTo(plainPage("home"));
      await save.fail(new Error("DB down"));
      expect(await message()).toHaveTextContent(LOST);
    });

    it("doesn't wipe an earlier one: each is told until the reader closes it, the newest first", async () => {
      const goTo = await openTopic();
      const [first, second] = [
        underway(store.addClip),
        underway(store.addClip),
      ];
      for (const title of ["First suggestion", "Second suggestion"]) {
        await publishNote(title);
        await userEvent.click(screen.getByText("Cancel"));
      }
      goTo(plainPage("home"));
      await first.fail(new Error("DB down"));
      await second.fail(new Error("DB down"));
      expect(await message()).toHaveTextContent(
        LOST.replace("First", "Second"),
      );
      await dismiss();
      expect(await message()).toHaveTextContent(LOST);
      await dismiss();
      expect(messages()).toEqual([]);
    });

    it("comes on top of what the next page has just said, which is back when it is closed", async () => {
      const goTo = await openTopic();
      const save = underway(store.addClip);
      await publishNote("First suggestion");
      await userEvent.click(screen.getByText("Cancel"));
      goTo(<TopicView key="second" />);
      await notRelevant("Second suggestion");
      await screen.findByRole("button", { name: "Undo" });
      await save.fail(new Error("DB down"));
      expect(await message()).toHaveTextContent(LOST);
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
      await dismiss();
      expect(screen.getByRole("button", { name: "Undo" })).toBeVisible();
    });

    it("opens no login prompt on the next page, and says that the session ended", async () => {
      const goTo = await openTopic();
      const save = underway(store.addClip);
      await publishNote("First suggestion");
      await userEvent.click(screen.getByText("Cancel"));
      goTo(plainPage("home"));
      await save.fail({ digest: "AUTH_REQUIRED" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(await message()).toHaveTextContent(
        "Your session ended, so your note on “First suggestion” wasn't saved.",
      );
    });

    it("hands the focus to the page when its button goes with it", async () => {
      const goTo = await openTopic();
      const save = underway(store.addClip);
      await publishNote("First suggestion");
      goTo(plainPage("home"));
      await save.fail(new Error("DB down"));
      screen.getByRole("button", { name: "Dismiss message" }).focus();
      await userEvent.keyboard("{Enter}");
      expect(screen.getByRole("main")).toHaveFocus();
    });

    it("is the only thing that is: nothing is said of a vote, or of a note that was saved", async () => {
      const goTo = await openTopic();
      const [vote, save] = [store.toggleUpvote, store.addClip].map(underway);
      await userEvent.click(screen.getByRole("button", { name: /^Upvote/ }));
      await publishNote("First suggestion");
      await userEvent.click(screen.getByText("Cancel"));
      goTo(plainPage("home"));
      screen.getByRole("main").focus();
      await vote.fail(new Error("DB down"));
      await save.succeed(clip("9", "First suggestion", { general: true }));
      expect(messages()).toEqual([]);
      expect(screen.getByRole("main")).toHaveFocus();
    });
  });

  it("puts no login prompt over a note that is being written", async () => {
    let fail!: (reason: unknown) => void;
    store.toggleUpvote.mockReturnValue(
      new Promise((_, reject) => (fail = reject)),
    );
    onPage([clip("1", "A clip")], [FIRST]);
    render(<TopicView />);
    await userEvent.click(
      await screen.findByRole("button", { name: /upvote/i }),
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: "Curate this clip: First suggestion",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "A note.");
    await act(async () => fail({ digest: "AUTH_REQUIRED" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("textbox")).toHaveFocus();
    expect(await message()).toHaveTextContent(/Your session ended/);
  });

  it("is said for a delete too", async () => {
    let fail!: (reason: unknown) => void;
    store.deleteClip.mockReturnValue(
      new Promise((_, reject) => (fail = reject)),
    );
    onPage([clip("1", "A clip")]);
    render(<TopicView />);
    await userEvent.click(
      await screen.findByRole("button", { name: /^Delete/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete clip" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await act(async () => fail(new Error("DB down")));
    expect(await message()).toHaveTextContent(
      "Couldn't delete “A clip” — please try again.",
    );
    expect(captions()).toContain("A clip");
  });
});

describe("The article stays put (AC27)", () => {
  const sections = [
    { slug: "one", title: "One", level: 2, html: "<p>First part.</p>" },
    { slug: "two", title: "Two", level: 2, html: "<p>Second part.</p>" },
  ];

  it.each([
    ["on a wide screen", false],
    ["on a phone, in open sections", true],
  ])(
    "keeps the same elements while the reader scrolls between sections, %s",
    (_, isPhone) => {
      const view = (activeSlug: string) => (
        <ArticleSections
          sections={sections}
          activeSlug={activeSlug}
          isPhone={isPhone}
          openH2Slugs={new Set(["one", "two"])}
        />
      );
      const { rerender } = render(view("one"));
      const before = [
        screen.getByText("First part."),
        screen.getByText("Second part."),
      ];
      rerender(view("two"));
      expect(screen.getByText("First part.")).toBe(before[0]);
      expect(screen.getByText("Second part.")).toBe(before[1]);
    },
  );

  it("does change when the article changes", () => {
    const { rerender } = render(<ArticleHtml html="<p>Old.</p>" />);
    rerender(<ArticleHtml html="<p>New.</p>" />);
    expect(screen.getByText("New.")).toBeInTheDocument();
    expect(screen.queryByText("Old.")).toBeNull();
  });

  it("keeps the lead in place through a vote", async () => {
    onPage([clip("1", "A clip")]);
    store.toggleUpvote.mockResolvedValue({ voted: true, count: 4 });
    render(<TopicView />);
    const vote = await screen.findByRole("button", {
      name: "Upvote this clip — 3 upvotes",
    });
    const lead = screen.getByText("The lead paragraph.");
    await userEvent.click(vote);
    await screen.findByRole("button", {
      name: /^Voted — 4 upvotes/,
    });
    expect(screen.getByText("The lead paragraph.")).toBe(lead);
  });
});

describe("The status message itself", () => {
  function Host({ onFocusLost = () => {} }: { onFocusLost?: () => void }) {
    const { message, show, clear } = useStatusMessage();
    return (
      <>
        <button onClick={() => show({ kind: "done", text: "Saved." })}>
          done
        </button>
        <button onClick={() => show({ kind: "problem", text: "It failed." })}>
          problem
        </button>
        <button
          onClick={() => show({ kind: "done", text: "Hidden.", undo: clear })}
        >
          undoable
        </button>
        <StatusMessage
          message={message}
          onClose={clear}
          onFocusLost={onFocusLost}
        />
      </>
    );
  }
  const press = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const shown = () => screen.queryByRole("region", { name: "Status message" });

  beforeEach(() => {
    vi.useFakeTimers();
    return () => vi.useRealTimers();
  });

  it("is a live region from the start, so a screen reader hears the first message", () => {
    render(<Host />);
    const live = screen.getByRole("status");
    expect(live).toBeEmptyDOMElement();
    press("done");
    expect(screen.getByRole("status")).toBe(live);
    expect(live).toHaveTextContent("Done: Saved.");
  });

  it("announces the same words again when the same thing happens again", () => {
    render(<Host />);
    press("problem");
    const first = screen.getByRole("status").firstChild;
    press("problem");
    expect(screen.getByRole("status").firstChild).not.toBe(first);
  });

  it("leaves by itself after a plain success, but waits for the reader otherwise", () => {
    render(<Host />);
    press("done");
    wait(DONE_MS);
    expect(shown()).toBeNull();
    for (const name of ["problem", "undoable"]) {
      press(name);
      wait(DONE_MS * 10);
      expect(shown()).toBeInTheDocument();
    }
  });

  it("stays while the pointer or the focus is on it", () => {
    render(<Host />);
    press("done");
    fireEvent.pointerEnter(shown()!, { pointerType: "mouse" });
    wait(DONE_MS * 2);
    expect(shown()).toBeInTheDocument();
    fireEvent.pointerLeave(shown()!);
    act(() => screen.getByRole("button", { name: "Dismiss message" }).focus());
    wait(DONE_MS * 2);
    expect(shown()).toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "done" }).focus());
    wait(DONE_MS);
    expect(shown()).toBeNull();
  });

  it("gives focus back when the focused button leaves with the message", () => {
    const onFocusLost = vi.fn();
    render(<Host onFocusLost={onFocusLost} />);
    const origin = screen.getByRole("button", { name: "problem" });
    act(() => origin.focus());
    press("problem");
    act(() => screen.getByRole("button", { name: "Dismiss message" }).focus());
    press("Dismiss message");
    expect(origin).toHaveFocus();
    expect(onFocusLost).not.toHaveBeenCalled();
  });
});

describe("A player goes with its video (AC25)", () => {
  const player = (name: string) => screen.queryByRole("region", { name });

  it("closes when the suggestion it plays is hidden from its card, and Undo doesn't reopen it", async () => {
    store.undoDismissal.mockResolvedValue(true);
    render(<TopicView />);
    wideWindow();
    await userEvent.click(await play("Second suggestion"));
    expect(player("Video preview")).toBeInTheDocument();
    const card = document.querySelector<HTMLElement>(
      `[data-card="${SECOND.id}"]`,
    )!;
    await userEvent.click(
      within(card).getByRole("button", { name: /Dismiss as not relevant/ }),
    );
    expect(player("Video preview")).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await play("Second suggestion");
    expect(player("Video preview")).toBeNull();
  });

  it("goes on playing when another suggestion is hidden", async () => {
    render(<TopicView />);
    wideWindow();
    await userEvent.click(await play("Second suggestion"));
    const frame = screen.getByTitle("Second suggestion");
    await notRelevant("First suggestion");
    expect(screen.getByTitle("Second suggestion")).toBe(frame);
  });

  it("closes when the curated video it plays is deleted", async () => {
    onPage([clip("1", "A clip")]);
    store.deleteClip.mockResolvedValue(undefined);
    render(<TopicView />);
    await userEvent.click(await play("A clip"));
    expect(player("Video player")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Delete/ }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /^Delete/,
      }),
    );
    await waitFor(() => expect(player("Video player")).toBeNull());
  });
});

describe("The phone player's vote (AC17)", () => {
  const inPlayer = () =>
    within(screen.getByRole("region", { name: "Video player" }));
  const openPanel = async () => {
    await userEvent.click(await play("A clip"));
    await userEvent.click(inPlayer().getByRole("button", { name: "Curate" }));
  };

  it("votes, shows it, and keeps the card's count in step", async () => {
    onPage([clip("1", "A clip")]);
    store.toggleUpvote.mockResolvedValue({ count: 4, voted: true });
    render(<TopicView />);
    await openPanel();
    const vote = inPlayer().getByRole("button", {
      name: "Upvote this clip — 3 upvotes",
    });
    expect(vote).toHaveTextContent("Upvote");
    await userEvent.click(vote);
    // The card and the player are two views of one vote.
    const voted = await screen.findAllByRole("button", {
      name: /^Voted — 4 upvotes/,
    });
    expect(voted).toHaveLength(2);
    expect(voted).toContain(vote);
    expect(vote).toHaveAttribute("aria-pressed", "true");
    expect(store.toggleUpvote).toHaveBeenCalledTimes(1);
  });

  it("is not offered signed out", async () => {
    signedOut();
    onPage([clip("1", "A clip")]);
    render(<TopicView />);
    await openPanel();
    expect(inPlayer().queryByRole("button", { name: /upvote/i })).toBeNull();
    expect(
      inPlayer().getByRole("button", {
        name: /Log in to curate videos for this topic/,
      }),
    ).toBeInTheDocument();
  });
});

describe('"No videos yet" is said only when it is true (AC8)', () => {
  it("invites nobody to log in before it knows whether they are", async () => {
    onPage([]);
    const session = vi.spyOn(nextAuth, "useSession").mockReturnValue({
      data: null,
      status: "loading",
    } as unknown as ReturnType<typeof nextAuth.useSession>);
    const main = () => within(screen.getByRole("main"));
    const { rerender } = render(<TopicView />);
    await screen.findByRole("heading", { name: "＋ No videos yet" });
    expect(main().queryByText(/log in/i)).toBeNull();

    session.mockRestore();
    rerender(<TopicView />);
    expect(
      await main().findByRole("button", { name: "＋ Add video" }),
    ).toBeInTheDocument();
    expect(main().queryByText(/log in/i)).toBeNull();
  });

  const none = () =>
    screen.queryByRole("heading", { name: "＋ No videos yet" });

  /** Turns the suggestion search on. */
  const withSearch = () => vi.stubEnv("NEXT_PUBLIC_YOUTUBE_SEARCH", "on");

  it("waits for the article, then for the search", async () => {
    withSearch();
    onPage([]);
    let articleArrives!: (a: FullArticle) => void;
    wikipedia.fetchFullArticle.mockReturnValue(
      new Promise((resolve) => (articleArrives = resolve)),
    );
    let searchEnds!: (found: Candidate[]) => void;
    store.suggestCandidates.mockReturnValue(
      new Promise((resolve) => (searchEnds = resolve)),
    );
    render(<TopicView />);

    // The videos are in and there are none, but the search can't start before the article is here.
    expect(await screen.findByText("Finding videos…")).toBeInTheDocument();
    expect(store.suggestCandidates).not.toHaveBeenCalled();
    expect(none()).toBeNull();

    await act(async () => articleArrives(article));
    expect(store.suggestCandidates).toHaveBeenCalledTimes(1);
    expect(none()).toBeNull();

    await act(async () => searchEnds([]));
    expect(none()).toBeInTheDocument();
    expect(screen.queryByText("Finding videos…")).toBeNull();
  });

  it("comes with a way to look again when the search didn't get through", async () => {
    withSearch();
    onPage([]);
    store.suggestCandidates.mockRejectedValueOnce(new Error("offline"));
    render(<TopicView />);
    await waitFor(() => expect(none()).toBeInTheDocument());
    expect(screen.queryByText(/Finding videos|Looking for/)).toBeNull();
    expect(
      screen.getByText("We couldn't look for suggestions just now."),
    ).toBeInTheDocument();

    let searchEnds!: (found: Candidate[]) => void;
    store.suggestCandidates.mockReturnValue(
      new Promise((resolve) => (searchEnds = resolve)),
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Finding videos…")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "＋ Suggested videos" }),
    ).toHaveFocus();
    await act(async () => searchEnds([FIRST]));
    expect(captions()).toEqual(["First suggestion"]);
    expect(screen.queryByText(/couldn't look/)).toBeNull();
  });

  it("says when the searches are used up, and doesn't offer to look again", async () => {
    withSearch();
    onPage([]);
    store.suggestCandidates.mockRejectedValue(new SearchesUsedUpError());
    render(<TopicView />);
    expect(
      await screen.findByText(
        "wiki+ has used up its YouTube searches for now. Suggestions should be back by tomorrow.",
      ),
    ).toBeInTheDocument();
    expect(none()).toBeInTheDocument();
    expect(screen.queryByText(/couldn't look/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(
      screen.getByText("Search a platform, or add one by link."),
    ).toBeInTheDocument();
  });

  it.each([
    ["failed", new Error("offline")],
    ["wasn't possible any more", new SearchesUsedUpError()],
  ])(
    "says nothing about a search that %s when there is something to show",
    async (_, error) => {
      withSearch();
      onPage([clip("1", "A clip")]);
      store.suggestCandidates.mockRejectedValue(error);
      render(<TopicView />);
      await play("A clip");
      await waitFor(() =>
        expect(screen.queryByText(/Finding videos|Looking for/)).toBeNull(),
      );
      expect(store.suggestCandidates).toHaveBeenCalled();
      expect(screen.queryByText(/couldn't look|used up/)).toBeNull();
    },
  );

  it("isn't said of a topic whose videos all belong to a section", async () => {
    onPage([clip("1", "A clip")]);
    render(<TopicView />);
    await play("A clip");
    expect(none()).toBeNull();
    expect(
      screen.getByRole("heading", { name: "＋ No general videos yet" }),
    ).toBeInTheDocument();
  });

  it("leaves the band, and its contents row, out for a reader with only section videos", async () => {
    signedOut();
    onPage([clip("1", "A clip")]);
    render(<TopicView />);
    await play("A clip");
    expect(document.querySelector("#general-band")).toBeNull();
    const contents = await screen.findByRole("navigation", {
      name: "Table of contents",
    });
    expect(
      within(contents)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["#sec-glycolysis"]);
  });

  it("has no empty side column", async () => {
    onPage([]);
    render(<TopicView />);
    await waitFor(() => expect(none()).toBeInTheDocument());
    expect(screen.queryByRole("complementary", { name: /videos/ })).toBeNull();
  });
});

describe("When Wikipedia can't be reached (AC30)", () => {
  const FAILED = "Couldn't load the article";
  const loading = () => document.querySelectorAll('main [aria-busy="true"]');
  const at = (title: string) => {
    address.pathname = `/topic/${title}/`;
    address.search = "";
    store.getTopicByTitle.mockResolvedValue(null);
  };

  it("says so, names the article, and tries again", async () => {
    at("Red_panda");
    wikipedia.resolvePage.mockRejectedValueOnce(new Error("offline"));
    render(<TopicView />);
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Red panda" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Open on Wikipedia/ }),
    ).toHaveAttribute("href", "https://en.wikipedia.org/wiki/Red%20panda");
    // Nothing else is on its way, and nothing false is said.
    expect(loading()).toHaveLength(0);
    expect(screen.queryByText(/no Wikipedia article/)).toBeNull();
    expect(screen.queryByText(/No videos/)).toBeNull();
    expect(screen.queryByText(/still here/)).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("main")).toHaveFocus();
    expect(await screen.findByText("The lead paragraph.")).toBeInTheDocument();
    expect(await play("First suggestion")).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it("does the same for an address that carries only an ID", async () => {
    store.getTopic.mockResolvedValue(null);
    wikipedia.qidToTitle.mockRejectedValueOnce(new Error("offline"));
    render(<TopicView />);
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Open on/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("The lead paragraph.")).toBeInTheDocument();
  });

  it("goes on with what wiki+ knows about the topic", async () => {
    at("Cellular_respiration");
    store.getTopicByTitle.mockResolvedValue(topic);
    wikipedia.resolvePage.mockRejectedValue(new Error("offline"));
    render(<TopicView />);
    expect(await play("First suggestion")).toBeInTheDocument();
    expect(store.getTopicPage).toHaveBeenCalledWith(QID);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it("says an article doesn't exist only when Wikipedia says so", async () => {
    at("Asdfqwer");
    wikipedia.resolvePage.mockResolvedValue({
      canonicalTitle: null,
      displayTitle: null,
      qid: null,
    });
    render(<TopicView />);
    expect(
      await screen.findByText("There's no Wikipedia article by that title"),
    ).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it("finishes loading an article that isn't in Wikidata, and says why it has no videos", async () => {
    // The database being down as well must not blame the videos: there are none to lose.
    at("Red_panda");
    store.getTopicByTitle.mockRejectedValue(new Error("DB down"));
    wikipedia.resolvePage.mockResolvedValue({
      canonicalTitle: "Red panda",
      displayTitle: "Red panda",
      qid: null,
    });
    vi.stubEnv("NEXT_PUBLIC_YOUTUBE_SEARCH", "on");
    render(<TopicView />);
    expect(
      await screen.findByText(/This article isn't in Wikidata yet/),
    ).toBeInTheDocument();
    expect(await screen.findByText("The lead paragraph.")).toBeInTheDocument();
    expect(loading()).toHaveLength(0);
    expect(screen.queryByText(/Couldn't load/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Watch|complete/ })).toBeNull();
    expect(store.getTopicPage).not.toHaveBeenCalled();
    expect(store.suggestCandidates).not.toHaveBeenCalled();
  });
});

describe("Looking isn't editing (AC32)", () => {
  const described: FullArticle = {
    ...article,
    lead: { ...article.lead, description: "How cells release energy" },
  };
  const record = {
    ...topic,
    description: "How cells release energy",
    closedToSuggestions: false,
  };

  /** Opens the topic with this record in the database, and waits until the page is complete. */
  async function open(
    saved: Partial<typeof record> | null,
    shown: FullArticle = described,
    answer = async (t: object) => ({ ...record, ...t }),
  ) {
    store.getTopicPage.mockResolvedValue({
      topic: saved,
      clips: [],
      dismissedKeys: [],
    });
    store.upsertTopic.mockImplementation(answer);
    wikipedia.fetchFullArticle.mockResolvedValue(shown);
    render(<TopicView />);
    await screen.findByText("The lead paragraph.");
    await screen.findByRole("button", { name: /^Watch topic/ });
    await act(async () => {});
  }

  it("saves nothing when the record is already right", async () => {
    await open(record);
    expect(store.upsertTopic).not.toHaveBeenCalled();
  });

  it("leaves the description on record alone when the article has none", async () => {
    await open(record, article);
    expect(store.upsertTopic).not.toHaveBeenCalled();
  });

  it("asks for nothing when nobody is signed in", async () => {
    signedOut();
    await open(null);
    expect(store.upsertTopic).not.toHaveBeenCalled();
  });

  it.each([
    ["title", { ...record, title: "Cell respiration" }],
    ["short description", { ...record, description: "Old words" }],
    ["missing description", { ...record, description: undefined }],
  ])("brings a changed %s up to date, once", async (_what, saved) => {
    await open(saved);
    expect(store.upsertTopic).toHaveBeenCalledTimes(1);
    expect(store.upsertTopic).toHaveBeenCalledWith({
      qid: QID,
      title: "Cellular respiration",
      description: "How cells release energy",
    });
  });

  it("asks once, whatever the answer", async () => {
    let answers = 0;
    const saved = { ...record, title: "Cell respiration" };
    await open(saved, described, async (t) => {
      answers += 1;
      // A few answers that don't match the article, then one that does, so that asking again ends.
      return { ...saved, ...(answers < 5 ? {} : t) };
    });
    expect(answers).toBe(1);
  });

  it("makes the record of a new topic, and its buttons work without a reload", async () => {
    store.setTopicClosedToSuggestions.mockImplementation(
      async (_qid, closed) => ({ ...record, closedToSuggestions: closed }),
    );
    await open(null);
    await userEvent.click(
      screen.getByRole("button", { name: /^Mark topic complete/ }),
    );
    expect(
      await screen.findByRole("button", { name: /^Reopen to suggestions/ }),
    ).toBeEnabled();
    expect(store.setTopicClosedToSuggestions).toHaveBeenCalledWith(QID, true);
    expect(store.upsertTopic).toHaveBeenCalledTimes(1);
  });

  it("leaves alone what a curator sets while the record is being brought up to date", async () => {
    const saved = { ...record, title: "Cell respiration" };
    let upToDate = (_saved: typeof record) => {};
    await open(
      saved,
      described,
      () => new Promise((resolve) => (upToDate = resolve)),
    );
    store.setTopicClosedToSuggestions.mockReturnValue(new Promise(() => {}));
    await play("First suggestion");
    await userEvent.click(
      screen.getByRole("button", { name: /^Mark topic complete/ }),
    );
    await act(async () => upToDate(saved));
    expect(screen.queryByRole("button", { name: /^Play:/ })).toBeNull();
  });

  it("makes the record once for everything that is saved while Wikipedia is still being asked", async () => {
    let recordMade = (_saved: typeof record) => {};
    await open(
      null,
      described,
      () => new Promise((resolve) => (recordMade = resolve)),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Watch topic/ }));
    await notRelevant("First suggestion");
    await notRelevant("Second suggestion");
    expect(store.addWatch).not.toHaveBeenCalled();
    recordMade(record);
    await waitFor(() => expect(store.addWatch).toHaveBeenCalledWith(QID));
    await waitFor(() => expect(store.recordDismissal).toHaveBeenCalledTimes(2));
    expect(store.upsertTopic).toHaveBeenCalledTimes(1);
  });

  it("makes the record before the first save when making it on opening failed", async () => {
    const saves: string[] = [];
    store.upsertTopic
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementation(async (t) => {
        saves.push("record");
        return { ...record, ...t };
      });
    for (const save of ["recordDismissal", "addWatch"] as const)
      store[save].mockImplementation(async () => void saves.push(save));
    store.getTopicPage.mockResolvedValue({
      topic: null,
      clips: [],
      dismissedKeys: [],
    });
    render(<TopicView />);
    await notRelevant("First suggestion");
    await waitFor(() => expect(saves).toEqual(["record", "recordDismissal"]));
    await userEvent.click(screen.getByRole("button", { name: /^Watch topic/ }));
    await waitFor(() =>
      expect(saves).toEqual(["record", "recordDismissal", "addWatch"]),
    );
  });
});

describe("Names and signs (AC33)", () => {
  const words = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  /** The words a control shows, without its decoration. */
  const shown = (control: Element) => {
    const copy = control.cloneNode(true) as Element;
    copy
      .querySelectorAll("[aria-hidden], .sr-only")
      .forEach((part) => part.remove());
    return words(copy.textContent ?? "");
  };

  it.each([false, true])(
    "names every plus-side control with the words it shows (complete: %s)",
    async (closedToSuggestions) => {
      vi.spyOn(nextAuth, "useSession").mockReturnValue({
        data: {
          user: { contributorId: VIEWER, username: "Mod", isModerator: true },
        },
        status: "authenticated",
        update: vi.fn(),
      } as unknown as ReturnType<typeof nextAuth.useSession>);
      const general = { general: true, sectionSlug: undefined };
      onPage(
        [
          clip("1", "The hero", general),
          clip("2", "A peer", general),
          clip("3", "A held one", { ...general, held: true }),
          clip("4", "In a section"),
        ],
        [FIRST],
      );
      store.getTopicPage.mockResolvedValue({
        ...(await store.getTopicPage()),
        topic: { ...topic, heroClipId: "1", closedToSuggestions },
      });
      const { container } = render(<TopicView />);
      await play("The hero");

      const main = container.querySelector("main")!;
      const controls = [...main.querySelectorAll("a, button")].filter(
        (el) =>
          el.hasAttribute("aria-label") &&
          !el.closest("header") &&
          // A video's name is its title; the badge on its picture only says where it plays.
          !/^(Play|Open on)/.test(el.getAttribute("aria-label")!) &&
          // A curator badge shows an initial.
          shown(el).length > 1,
      );
      expect(controls.length).toBeGreaterThan(12);
      const mismatched = controls
        .filter(
          (el) => !words(el.getAttribute("aria-label")!).includes(shown(el)),
        )
        .map((el) => [shown(el), el.getAttribute("aria-label")]);
      expect(mismatched).toEqual([]);
    },
  );

  it("draws the play sign, so high contrast can't turn it into a square", async () => {
    onPage([clip("1", "A clip")]);
    render(<TopicView />);
    const button = await play("A clip");
    expect(button.querySelector("svg path")).not.toBeNull();
    expect(button.querySelector('[class*="border-y-transparent"]')).toBeNull();
  });
});

describe("The page behind a phone's player (AC39)", () => {
  /** A phone that can be turned. */
  function phone(sideways: boolean) {
    const listeners = new Set<(e: MediaQueryListEvent) => void>();
    const answer = (query: string) => query.includes("landscape") && sideways;
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: answer(query),
          media: query,
          addEventListener: (_: string, tell: () => void) => {
            if (query.includes("landscape")) listeners.add(tell);
          },
          removeEventListener: (_: string, tell: () => void) =>
            listeners.delete(tell),
        }) as unknown as MediaQueryList,
    );
    return (turned: boolean) =>
      act(() => {
        sideways = turned;
        for (const tell of listeners)
          tell({ matches: turned } as MediaQueryListEvent);
      });
  }
  const main = () => document.querySelector("main")!;
  const header = () => document.querySelector("header.header-shared")!;
  const outOfReach = () => [
    main().hasAttribute("inert"),
    header().closest("[inert]") !== null,
  ];

  it("can't be reached while the video fills the window, and can once it doesn't", async () => {
    const turn = phone(false);
    render(<TopicView />);
    await userEvent.click(await play("First suggestion"));
    expect(outOfReach()).toEqual([false, false]);
    turn(true);
    expect(outOfReach()).toEqual([true, true]);
    turn(false);
    expect(outOfReach()).toEqual([false, false]);
  });

  it("can be reached again by the time the focus goes back to it", async () => {
    phone(true);
    render(<TopicView />);
    const opener = await play("First suggestion");
    await userEvent.click(opener);
    expect(outOfReach()).toEqual([true, true]);
    // A browser refuses the focus to anything out of reach. jsdom doesn't, so it is asked at that moment.
    const then = vi.fn();
    opener.addEventListener("focus", () => then(...outOfReach()));
    await userEvent.click(
      screen.getByRole("button", { name: "Close video player" }),
    );
    expect(opener).toHaveFocus();
    expect(then.mock.calls).toEqual([[false, false]]);
  });

  it("is told how much of the window a docked player covers", async () => {
    phone(false);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 390, 280),
    );
    render(<TopicView />);
    const covered = (edge: string) =>
      main().style.getPropertyValue(`--covered-${edge}`);
    expect(covered("bottom")).toBe("0px");
    await userEvent.click(await play("First suggestion"));
    expect(covered("bottom")).toBe("280px");
    await userEvent.click(
      screen.getByRole("button", { name: "Move to top of the screen" }),
    );
    expect(covered("top")).toBe("280px");
    expect(covered("bottom")).toBe("");
  });
});
