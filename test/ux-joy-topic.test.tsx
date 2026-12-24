import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ArticleHtml, ArticleSections } from "@/components/topic/ArticleBody";
import {
  StatusMessage,
  useStatusMessage,
  DONE_MS,
} from "@/components/topic/StatusMessage";
import type { Candidate, Clip } from "@/lib/data/types";
import type { FullArticle } from "@/lib/wiki/article";

// The Topic page after the joy pass (docs/specs/ux-joy-pass.md): one status message (AC11, AC12), Undo
// for "Not relevant" (AC13), a failed read that can be tried again (AC14), focus that keeps the reader's
// place (AC25), one request for the topic's data (AC26), and an article that stays put (AC27).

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
  addClip: vi.fn(),
  updateClip: vi.fn(),
  deleteClip: vi.fn(),
}));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(`qid=${QID}`),
  usePathname: () => "/topic/",
  useRouter: () => router,
}));
vi.mock("@/lib/wiki/article", () => ({
  qidToTitle: vi.fn(async () => "Cellular respiration"),
  titleToQid: vi.fn(async () => QID),
  resolvePage: vi.fn(async () => ({
    canonicalTitle: "Cellular respiration",
    displayTitle: "Cellular respiration",
    qid: QID,
  })),
  fetchFullArticle: vi.fn(async () => article),
}));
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
});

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
    // Wide enough for the docked player.
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query.includes("min-width"),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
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
    expect(
      await screen.findByText("Couldn't load curated videos."),
    ).toBeInTheDocument();
    const lead = screen.getByText("The lead paragraph.");

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await play("A clip")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load curated videos.")).toBeNull();
    expect(screen.getByText("The lead paragraph.")).toBe(lead);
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
      "Couldn't publish. Your note wasn't saved.",
    );
  });

  it("opens the login prompt when the login ran out", async () => {
    await publishCloseAndFailWith({ digest: "AUTH_REQUIRED" });
    expect(
      await screen.findByRole("dialog", { name: "Log in again" }),
    ).toBeInTheDocument();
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
      name: /^You upvoted this clip — 4 upvotes/,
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
