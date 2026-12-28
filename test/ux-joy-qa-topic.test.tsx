import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as nextAuth from "next-auth/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Candidate, Clip } from "@/lib/data/types";

// Topic page behavior from docs/specs/ux-joy-pass.md that the other suites leave open: the confirmation
// after adding by link and after a moderator's removal (AC12), the message above a docked phone player
// (AC11), publishing from the same window after logging in again (AC28), and a login that ends and comes
// back while a note is being written (AC29).

const QID = "Q189603";
const VIEWER = 1;
const video = (id: string) => ({
  topicQid: QID,
  platform: "youtube" as const,
  platformLabel: "YouTube",
  orientation: "horizontal" as const,
  watchUrl: `https://www.youtube.com/watch?v=${id}`,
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
  curatorId: VIEWER,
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
  addClip: vi.fn(),
  removeClip: vi.fn(),
}));

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("qid=Q189603"),
  usePathname: () => "/topic/",
  useRouter: () => router, // one object for the whole test, as in the app
}));
vi.mock("@/lib/embed/oembed", () => ({
  resolveOEmbedAction: async () => ({ ok: true, meta: { title: "The video", authorName: "Maker" } }),
}));
vi.mock("@/lib/wiki/article", () => {
  const title = "Cellular respiration";
  const url = "https://en.wikipedia.org/wiki/Cellular_respiration";
  return {
    qidToTitle: async () => title,
    titleToQid: async () => "Q189603",
    resolvePage: async () => ({ canonicalTitle: title, displayTitle: title, qid: "Q189603" }),
    fetchFullArticle: async () => ({
      title,
      displayTitle: title,
      url,
      styleCss: "",
      lead: { title, url, leadHtml: "<p>The lead paragraph.</p>" },
      sections: [{ slug: "glycolysis", title: "Glycolysis", level: 2, html: "<p>Body.</p>" }],
    }),
  };
});
vi.mock("@/lib/data", async () => {
  const { buildDataMock } = await import("./helpers/data-mock");
  return { ...buildDataMock(), store };
});

import { TopicView } from "@/app/topic/TopicView";
import { AuthRequiredError } from "@/lib/auth/require-session";

const topic = { qid: QID, title: "Cellular respiration" };
const FIRST = candidate("AAAAAAAAAAA", "First suggestion");
const SECOND = candidate("BBBBBBBBBBB", "Second suggestion");

function onPage(clips: Clip[], candidates: Candidate[] = []) {
  store.getTopicPage.mockResolvedValue({ topic, clips, dismissedKeys: [] });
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
  onPage([], [FIRST, SECOND]);
});

const session = (user: object | null) =>
  ({
    data: user && { user, expires: "2099-01-01T00:00:00.000Z" },
    status: user ? "authenticated" : "unauthenticated",
    update: vi.fn(),
  }) as unknown as ReturnType<typeof nextAuth.useSession>;
const CURATOR = { contributorId: VIEWER, username: "TestCurator" };

const status = () => screen.findByRole("region", { name: "Status message" });
const play = (caption: string) => screen.findByRole("button", { name: `Play: ${caption}` });
const notRelevant = async (caption: string) =>
  userEvent.click(
    await screen.findByRole("button", { name: new RegExp(`not relevant.*${caption}`, "i") }),
  );
const openCurate = async (caption: string) =>
  userEvent.click(
    await screen.findByRole("button", { name: new RegExp(`^Curate this.*${caption}`, "i") }),
  );

describe("What just happened is confirmed (AC12)", () => {
  it("after adding a video by link", async () => {
    store.addClip.mockResolvedValue(clip("9", "The video"));
    render(<TopicView />);
    await userEvent.click(await screen.findByRole("button", { name: "＋ Add video" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByPlaceholderText(/youtu\.be/));
    await userEvent.paste("https://www.youtube.com/watch?v=ZZZZZZZZZZZ");
    await userEvent.type(await within(dialog).findByPlaceholderText(/Separate fact/), "A note.");
    await userEvent.click(within(dialog).getByRole("checkbox"));
    await userEvent.click(within(dialog).getByRole("button", { name: /Add & curate/ }));

    expect(await status()).toHaveTextContent(
      "Done: Added. Your video and note are now live on this topic.",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await play("The video")).toBeInTheDocument();
  });

  it("after a moderator removes someone's curation, with the focus on the next card", async () => {
    vi.spyOn(nextAuth, "useSession").mockReturnValue(session({ ...CURATOR, isModerator: true }));
    onPage([
      clip("1", "Off topic", { curatorId: 7, curatedBy: "Someone" }),
      clip("2", "On topic", { curatorId: 7, curatedBy: "Someone" }),
    ]);
    store.removeClip.mockResolvedValue(undefined);
    render(<TopicView />);
    await userEvent.click(
      await screen.findByRole("button", { name: /^Remove\b.*moderator.*Off topic/i }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Remove clip" }),
    );

    expect(await status()).toHaveTextContent("Done: Removed. This curation is no longer shown.");
    expect(store.removeClip).toHaveBeenCalledWith("1", undefined, null);
    expect(screen.queryByRole("button", { name: "Play: Off topic" })).toBeNull();
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "Play: On topic" })).toHaveFocus(),
    );
  });
});

describe("The message and a docked phone player (AC11)", () => {
  // jsdom has no layout, so the dock's height is given here. The message's offset must follow it.
  const lift = (message: HTMLElement) => message.style.getPropertyValue("--status-lift");

  it("sits above a player docked at the bottom, and drops down when the player isn't there", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 390, 268),
    );
    render(<TopicView />);
    await userEvent.click(await play("Second suggestion"));
    await notRelevant("First suggestion");
    const message = await status();
    expect(lift(message)).toBe("268px");

    await userEvent.click(screen.getByRole("button", { name: /to top/i }));
    expect(lift(message)).toBe("0px");
    await userEvent.click(screen.getByRole("button", { name: /to bottom/i }));
    expect(lift(message)).toBe("268px");
    await userEvent.click(screen.getByRole("button", { name: /^close.*(player|preview|video)/i }));
    expect(lift(message)).toBe("0px");
  });
});

describe("A login that ends while a note is being written", () => {
  it("publishes from the same window once the reader has logged in again (AC28)", async () => {
    store.addClip.mockRejectedValueOnce(
      Object.assign(new Error("An error occurred in the Server Components render."), {
        digest: new AuthRequiredError().digest,
      }),
    );
    render(<TopicView />);
    await openCurate("First suggestion");
    await userEvent.type(screen.getByRole("textbox"), "What it gets right.");
    await userEvent.click(screen.getByRole("checkbox"));
    const publish = screen.getByRole("button", { name: /Publish curation/ });
    await userEvent.click(publish);
    expect(await screen.findByRole("link", { name: /Log in from a new tab/ })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("textbox")).toHaveValue("What it gets right.");

    store.addClip.mockResolvedValueOnce(clip("9", "First suggestion"));
    await userEvent.click(publish);
    expect(await status()).toHaveTextContent("Done: Published. Your note is now live on this topic.");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(store.addClip.mock.lastCall![0]).toMatchObject({ contextNote: "What it gets right." });
  });

  it("leaves the window, the words, and the cursor alone when the page notices (AC29)", async () => {
    const useSession = vi.spyOn(nextAuth, "useSession").mockReturnValue(session(CURATOR));
    const page = render(<TopicView />);
    await openCurate("First suggestion");
    const note = screen.getByRole("textbox");
    await userEvent.type(note, "Half a sen");
    // Coming back to the tab makes the page ask for the login again. Each answer is a new object.
    for (const user of [null, { ...CURATOR }]) {
      useSession.mockReturnValue(session(user));
      page.rerender(<TopicView />);
      await act(async () => {});
      expect(note).toHaveFocus();
    }
    await userEvent.keyboard("tence.");
    expect(screen.getByRole("textbox")).toBe(note);
    expect(note).toHaveValue("Half a sentence.");
  });
});
