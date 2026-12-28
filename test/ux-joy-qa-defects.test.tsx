import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Candidate, Clip } from "@/lib/data/types";

// Defects found in the review of the joy pass (docs/specs/ux-joy-pass.md). Each test states the rule and
// fails until the code follows it. The server-side ones are in ux-joy-qa-defects-store.test.ts.

const QID = "Q189603";
const link = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const video = (id: string) => ({
  topicQid: QID,
  platform: "youtube" as const,
  platformLabel: "YouTube",
  orientation: "horizontal" as const,
  watchUrl: link(id),
  embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
  creator: { handle: "@maker", name: "Maker", platform: "youtube" as const, url: "https://youtube.com/@maker" },
});
const candidate = (id: string, caption: string): Candidate => ({
  ...video(id),
  id: `cand_${id}`,
  caption,
  vetted: false,
  source: "YouTube",
  matchReason: "Mentions it",
  general: true,
});
const clip = (id: string, caption: string, over: Partial<Clip> = {}): Clip => ({
  ...video(id),
  id,
  caption,
  contextNote: "A clear, careful overview.",
  stance: "explainer",
  accuracyFlag: "accurate",
  general: true,
  curatedBy: "TestCurator",
  curatorId: 1,
  upvotes: 3,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

const store = vi.hoisted(() => ({
  getTopicPage: vi.fn(),
  getTopic: vi.fn(),
  getTopicByTitle: vi.fn(),
  listCandidates: vi.fn(),
  suggestCandidates: vi.fn(),
  upsertTopic: vi.fn(),
  votedClipIds: vi.fn(),
  isWatching: vi.fn(),
  recordDismissal: vi.fn(),
  undoDismissal: vi.fn(),
  addClip: vi.fn(),
  updateClip: vi.fn(),
  setTopicClosedToSuggestions: vi.fn(),
  getContributorByUsername: vi.fn(),
  listClipsByContributor: vi.fn(),
  listRecentCurations: vi.fn(),
}));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const address = vi.hoisted(() => ({ pathname: "", search: "" }));
const lookUpVideo = vi.hoisted(() => vi.fn());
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
vi.mock("@/lib/embed/oembed", () => ({ resolveOEmbedAction: lookUpVideo }));
vi.mock("@/lib/wiki/article", () => wikipedia);
vi.mock("@/lib/data", async () => {
  const { buildDataMock } = await import("./helpers/data-mock");
  return { ...buildDataMock(), store };
});

import ContributePage from "@/app/contribute/page";
import { ProfileView } from "@/app/contributor/ProfileView";
import { RecentFeedView } from "@/app/recent/RecentFeedView";
import { TopicView } from "@/app/topic/TopicView";
import { AddModal } from "@/components/topic/AddModal";

const TITLE = "Cellular respiration";
const topic = { qid: QID, title: TITLE };
const FIRST = candidate("AAAAAAAAAAA", "First suggestion");
const SECOND = candidate("BBBBBBBBBBB", "Second suggestion");
const found = (title: string) => ({ ok: true, meta: { title, authorName: "Maker" } });

function onPage(clips: Clip[], candidates: Candidate[] = []) {
  store.getTopicPage.mockResolvedValue({ topic, clips, dismissedKeys: [] });
  store.listCandidates.mockResolvedValue(candidates);
}

beforeEach(() => {
  for (const call of [...Object.values(store), ...Object.values(wikipedia), lookUpVideo])
    call.mockReset();
  store.getTopic.mockResolvedValue(topic);
  store.getTopicByTitle.mockResolvedValue(topic);
  store.suggestCandidates.mockResolvedValue([]);
  store.upsertTopic.mockResolvedValue(topic);
  store.votedClipIds.mockResolvedValue([]);
  store.isWatching.mockResolvedValue(false);
  store.recordDismissal.mockResolvedValue(undefined);
  onPage([], [FIRST, SECOND]);
  lookUpVideo.mockResolvedValue(found("The video"));
  address.pathname = "/topic/";
  address.search = `qid=${QID}`;
  const url = "https://en.wikipedia.org/wiki/Cellular_respiration";
  wikipedia.qidToTitle.mockResolvedValue(TITLE);
  wikipedia.titleToQid.mockResolvedValue(QID);
  wikipedia.resolvePage.mockResolvedValue({ canonicalTitle: TITLE, displayTitle: TITLE, qid: QID });
  wikipedia.fetchFullArticle.mockResolvedValue({
    title: TITLE,
    displayTitle: TITLE,
    url,
    styleCss: "",
    lead: { title: TITLE, url, leadHtml: "<p>The lead paragraph.</p>" },
    sections: [{ slug: "glycolysis", title: "Glycolysis", level: 2, html: "<p>Body.</p>" }],
  });
});

/** An answer that comes when the test says so. */
function pending<T>() {
  let succeed!: (value: T) => void;
  let fail!: (error: unknown) => void;
  const answer = new Promise<T>((resolve, reject) => {
    succeed = resolve;
    fail = reject;
  });
  return { answer, succeed, fail };
}
/** Long enough for the next frame, when the page moves the focus. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));
const message = () => screen.queryByRole("region", { name: "Status message" });
const captions = () =>
  screen
    .queryAllByRole("button", { name: /^Play: / })
    .map((button) => button.getAttribute("aria-label")!.slice("Play: ".length));
const note = () => screen.getByPlaceholderText<HTMLTextAreaElement>(/Separate fact/);
const press = async (name: RegExp | string) =>
  userEvent.click(await screen.findByRole("button", { name }));
const openCurate = (caption: string) => press(new RegExp(`^Curate this.*${caption}`, "i"));
const pasteLink = async (id: string) => {
  const field = screen.getByPlaceholderText(/youtu\.be/);
  await userEvent.clear(field);
  await userEvent.click(field);
  await userEvent.paste(link(id));
};

/** Publishes a note about a suggestion, and closes the window before the save has finished. */
async function publishAndClose(caption: string) {
  await openCurate(caption);
  await userEvent.type(note(), "A note.");
  await userEvent.click(screen.getByRole("checkbox"));
  await press(/Publish curation/);
  await userEvent.click(screen.getByText("Cancel"));
  expect(screen.queryByRole("dialog")).toBeNull();
}
async function addByLink(id: string) {
  await press("＋ Add video");
  await pasteLink(id);
  await userEvent.type(await screen.findByPlaceholderText(/Separate fact/), "A note.");
  await userEvent.click(screen.getByRole("checkbox"));
  await press(/Add & curate/);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await settle();
}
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

describe("A save that ends after its window has closed", () => {
  it("is reported when it failed, even while another note window is open (AC11, AC16)", async () => {
    const save = pending<Clip>();
    store.addClip.mockReturnValue(save.answer);
    render(<TopicView />);
    await publishAndClose("First suggestion");
    await openCurate("Second suggestion");
    await act(async () => save.fail(new Error("DB down")));
    await settle();
    // Right away, or once the second window is out of the way.
    if (!message()) await userEvent.click(screen.getByText("Cancel"));
    expect(message()).toHaveTextContent(/note wasn't saved/);
  });

  it("leaves the cursor in the other window (AC29)", async () => {
    const save = pending<Clip>();
    store.addClip.mockReturnValue(save.answer);
    render(<TopicView />);
    await publishAndClose("First suggestion");
    await openCurate("Second suggestion");
    await userEvent.type(note(), "Half a sen");
    await act(async () => save.succeed(clip("9", "First suggestion")));
    await settle();
    await userEvent.keyboard("tence.");
    expect(note()).toHaveValue("Half a sentence.");
  });

  it("leaves the cursor alone on the page the reader has gone to (AC29)", async () => {
    const save = pending<Clip>();
    store.addClip.mockReturnValue(save.answer);
    const page = render(<TopicView />);
    await publishAndClose("First suggestion");
    page.unmount();
    render(
      <main id="main-content" tabIndex={-1}>
        <input aria-label="Search" />
      </main>,
    );
    await userEvent.type(screen.getByLabelText("Search"), "photo");
    await act(async () => save.succeed(clip("9", "First suggestion")));
    await settle();
    await userEvent.keyboard("synthesis");
    expect(screen.getByLabelText("Search")).toHaveValue("photosynthesis");
  });

  it("is reported on a profile page too (AC11)", async () => {
    address.pathname = "/contributor/TestCurator/";
    store.getContributorByUsername.mockResolvedValue({ id: 1, username: "TestCurator" });
    store.listClipsByContributor.mockResolvedValue([{ ...clip("1", "Mine"), topicTitle: "Cat" }]);
    const save = pending<Clip>();
    store.updateClip.mockReturnValue(save.answer);
    render(<ProfileView />);
    await press(/^Edit/);
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(note(), " And what it leaves out.");
    for (const box of within(dialog).queryAllByRole("checkbox")) await userEvent.click(box);
    await userEvent.click(within(dialog).getByRole("button", { name: /Save/ }));
    await userEvent.click(within(dialog).getByText("Cancel"));
    await act(async () => save.fail(new Error("DB down")));
    await settle();
    expect(document.body).toHaveTextContent(/couldn't save|wasn't saved/i);
  });
});

describe("The add window", () => {
  const open = () =>
    render(
      <AddModal
        sections={[{ slug: "glycolysis", title: "Glycolysis" }]}
        topicQid={QID}
        onClose={() => {}}
        onSubmit={async () => ({ outcome: "added" })}
      />,
    );

  it("ends the lookup when the request itself fails, so it can be tried again (AC15)", async () => {
    // A Server Action rejects when the browser is offline, the server answers 5xx, or a new version is out.
    lookUpVideo.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      open();
      await pasteLink("AAAAAAAAAAA");
      await settle();
      expect(screen.queryByText("Fetching…")).toBeNull();
      expect(screen.getByRole("button", { name: /Try again/ })).toBeEnabled();
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("leaves the cursor in the note when a second lookup fails (AC29)", async () => {
    open();
    await pasteLink("AAAAAAAAAAA");
    await waitFor(() => expect(note()).toHaveFocus());
    const second = pending<unknown>();
    lookUpVideo.mockReturnValueOnce(second.answer);
    await pasteLink("BBBBBBBBBBB");
    await userEvent.click(note());
    await userEvent.type(note(), "Clear and ");
    await act(async () => second.succeed({ ok: false, reason: "failed" }));
    await settle();
    await userEvent.keyboard("careful.");
    expect(note()).toHaveValue("Clear and careful.");
  });

  it("leaves the cursor where the reader went when a second lookup succeeds (AC29)", async () => {
    open();
    await pasteLink("AAAAAAAAAAA");
    await waitFor(() => expect(note()).toHaveFocus());
    const second = pending<unknown>();
    lookUpVideo.mockReturnValueOnce(second.answer);
    await pasteLink("BBBBBBBBBBB");
    const stance = screen.getByRole("combobox", { name: "Stance" });
    act(() => stance.focus());
    await act(async () => second.succeed(found("Another video")));
    await settle();
    expect(stance).toHaveFocus();
  });
});

describe("Undo right after hiding a second suggestion (AC13)", () => {
  it("never leaves the second one hidden with no way back", async () => {
    render(<TopicView />);
    await press(/not relevant.*First suggestion/i);
    await screen.findByRole("button", { name: "Undo" });
    const save = pending<void>();
    store.recordDismissal.mockReturnValueOnce(save.answer);
    // A browser sends Server Actions one at a time, so an undo asked for now is answered after the save.
    store.undoDismissal.mockImplementation(() => save.answer.then(() => true));
    await press(/not relevant.*Second suggestion/i);
    await userEvent.keyboard("{Control>}z{/Control}");
    await act(async () => save.succeed());
    await settle();
    // Back already, or still offered.
    if (screen.queryByRole("button", { name: "Undo" })) await press("Undo");
    await settle();
    expect(captions()).toContain("Second suggestion");
  });
});

describe("A player goes with its video (AC25)", () => {
  const player = () => screen.queryByRole("region", { name: "Video preview" });

  it("when the video it previews is added by link", async () => {
    store.addClip.mockResolvedValue(clip("9", "The video", { watchUrl: SECOND.watchUrl }));
    render(<TopicView />);
    wideWindow();
    await press("Play: Second suggestion");
    expect(player()).toBeInTheDocument();
    await addByLink("BBBBBBBBBBB");
    expect(captions()).not.toContain("Second suggestion");
    expect(player()).toBeNull();
  });

  it("when the topic is marked complete and its suggestions leave", async () => {
    store.setTopicClosedToSuggestions.mockResolvedValue({ ...topic, closedToSuggestions: true });
    render(<TopicView />);
    wideWindow();
    await press("Play: Second suggestion");
    expect(player()).toBeInTheDocument();
    await press(/^Mark (this )?topic complete/);
    await settle();
    expect(captions()).toEqual([]);
    expect(player()).toBeNull();
  });
});

describe("The focus is never dropped at the top of the page (AC25)", () => {
  const kept = () => expect(document.activeElement).not.toBe(document.body);

  it("after the first video of an empty topic is added", async () => {
    onPage([]);
    store.addClip.mockResolvedValue(clip("9", "The video"));
    render(<TopicView />);
    await addByLink("ZZZZZZZZZZZ");
    kept();
  });

  it("after an edit that moves the card to a section", async () => {
    const mine = clip("1", "Mine");
    onPage([mine, clip("2", "Other")]);
    store.updateClip.mockResolvedValue({
      ...mine,
      general: false,
      sectionSlug: "glycolysis",
      sectionLabel: "Glycolysis",
    });
    render(<TopicView />);
    await press(/^Edit.*Mine/);
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: /save/i }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await settle();
    kept();
  });

  it("after Try again on a feed", async () => {
    store.listRecentCurations
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ items: [{ ...clip("1", "Mine"), topicTitle: "Cat" }], nextCursor: null });
    render(<RecentFeedView />);
    await press("Try again");
    await screen.findByRole("article");
    await settle();
    kept();
  });

  it("after Try again on a profile", async () => {
    address.pathname = "/contributor/TestCurator/";
    store.getContributorByUsername
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ id: 1, username: "TestCurator" });
    store.listClipsByContributor.mockResolvedValue([]);
    render(<ProfileView />);
    await press("Try again");
    await screen.findByRole("heading", { name: "TestCurator" });
    await settle();
    kept();
  });

  it("after Add another on /contribute", async () => {
    address.pathname = "/contribute/";
    store.addClip.mockResolvedValue(clip("9", "The video"));
    render(<ContributePage />);
    await userEvent.type(screen.getByLabelText("Topic Wikidata QID"), QID);
    await userEvent.type(screen.getByLabelText("Video URL"), link("ZZZZZZZZZZZ"));
    await userEvent.type(screen.getByLabelText(/Context note/), "A note.");
    for (const box of screen.queryAllByRole("checkbox")) await userEvent.click(box);
    await press("Add clip");
    await press("Add another");
    await settle();
    kept();
  });
});

describe("An error inside an HTTP 200 answer is no answer (AC30)", () => {
  // MediaWiki reports a database error, a read-only database, and lag this way.
  it.each(["resolvePage", "qidToTitle"] as const)("%s throws", async (call) => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ error: { code: "internal_api_error_DBQueryError", info: "Caught exception" } }),
    );
    try {
      const real = await vi.importActual<typeof import("@/lib/wiki/article")>("@/lib/wiki/article");
      await expect(real[call](call === "qidToTitle" ? "Q146" : "Cat")).rejects.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
