import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ContributorClip } from "@/lib/data/types";

// Finding your way (docs/specs/ux-joy-pass.md AC1–AC4, AC14 home, AC18, AC23): page titles, the skip
// link and its landmark, the menu and footer links to the feeds, the feeds' names and Next control, the
// home page's featured curation, and the contribute page.

const push = vi.fn();
let pathname = "/";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
}));

const store = vi.hoisted(() => ({
  listCuratedTopics: vi.fn(),
  listRecentCurations: vi.fn(),
  listWatchlistCurations: vi.fn(),
  upsertTopic: vi.fn(),
  addClip: vi.fn(),
  getContributorByUsername: vi.fn(),
  listClipsByContributor: vi.fn(),
  updateClip: vi.fn(),
  deleteClip: vi.fn(),
}));
vi.mock("@/lib/data", () => ({ store }));

const qidToTitle = vi.hoisted(() => vi.fn());
vi.mock("@/lib/wiki/article", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/wiki/article")>()),
  qidToTitle: (...a: unknown[]) => qidToTitle(...a),
}));

import { metadata as rootMetadata } from "@/app/layout";
import { metadata as aboutMetadata } from "@/app/about/page";
import { metadata as dataMetadata } from "@/app/about/data/page";
import { metadata as contributeMetadata } from "@/app/contribute/layout";
import { metadata as recentMetadata } from "@/app/recent/page";
import { metadata as watchlistMetadata } from "@/app/watchlist/page";
import { generateMetadata as topicMetadata } from "@/app/topic/[[...slug]]/page";
import { generateMetadata as profileMetadata } from "@/app/contributor/[username]/page";
import HomePage from "@/app/page";
import ContributePage from "@/app/contribute/page";
import { ProfileView } from "@/app/contributor/ProfileView";
import { RecentFeedView } from "@/app/recent/RecentFeedView";
import { WatchlistView } from "@/app/watchlist/WatchlistView";
import { SiteFooter } from "@/components/chrome/SiteFooter";
import { MAIN_CONTENT_ID, SkipLink } from "@/components/chrome/SkipLink";
import { NoArticleError } from "@/lib/server/wikipedia";
import { nameInitial } from "@/lib/ui/nameInitial";
import { useDocumentTitle } from "@/lib/ui/useDocumentTitle";

function clip(
  id: string,
  over: Partial<ContributorClip> = {},
): ContributorClip {
  return {
    id,
    topicQid: "Q11982",
    topicTitle: "Photosynthesis",
    platform: "youtube",
    platformLabel: "YouTube",
    orientation: "horizontal",
    watchUrl: `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
    caption: `Clip ${id}`,
    creator: { handle: "@maker", name: "Maker", platform: "youtube" },
    contextNote: `Note for ${id}`,
    stance: "explainer",
    accuracyFlag: "accurate",
    curatedBy: "Ragesoss",
    upvotes: 0,
    ...over,
  } as ContributorClip;
}

beforeEach(() => {
  pathname = "/";
  push.mockReset();
  for (const fn of Object.values(store)) fn.mockReset();
  qidToTitle.mockReset();
  store.listCuratedTopics.mockResolvedValue([]);
  store.listRecentCurations.mockResolvedValue({ items: [], nextCursor: null });
  store.listWatchlistCurations.mockResolvedValue({
    items: [],
    nextCursor: null,
    watchedTopicCount: 0,
  });
});
afterEach(() => {
  cleanup();
  document.title = "";
});

describe("AC1 — every page names itself", () => {
  it("the root layout sets the pattern, and each static route exports its own name", () => {
    expect(rootMetadata.title).toEqual({
      default: "Wiki+plus: Wikipedia, plus video",
      template: "%s - Wiki+plus",
    });
    expect(aboutMetadata.title).toBe("How it works");
    expect(dataMetadata.title).toBe("About your data");
    expect(contributeMetadata.title).toBe("Add a clip");
    expect(recentMetadata.title).toBe("Recent curations");
    expect(watchlistMetadata.title).toBe("Your watchlist");
  });

  it("a topic is named from its address on the server, slashes and underscores included", async () => {
    const named = await topicMetadata({
      params: Promise.resolve({ slug: ["AC", "DC_(band)"] }),
    });
    expect(named.title).toBe("AC/DC (band)");
    expect(named.description).toContain("AC/DC (band)");
    // The bare /topic/ route has no name of its own: the site title stands.
    expect(await topicMetadata({ params: Promise.resolve({}) })).toEqual({});
  });

  it("a profile is named from its address on the server", async () => {
    const named = await profileMetadata({
      params: Promise.resolve({ username: "Jane_Doe" }),
    });
    expect(named.title).toBe("Jane Doe");
  });

  it("a client title survives the framework writing its own <title> afterwards", async () => {
    function Page() {
      useDocumentTitle("Photosynthesis");
      return null;
    }
    render(<Page />);
    expect(document.title).toBe("Photosynthesis - Wiki+plus");
    // Next can insert a server-named <title> after hydration (seen in the review: it overwrote the
    // topic's name about 100 ms in).
    await act(async () => {
      document.querySelectorAll("title").forEach((t) => t.remove());
      const late = document.createElement("title");
      late.textContent = "photosynthesis - Wiki+plus";
      document.head.appendChild(late);
      await Promise.resolve();
    });
    expect(document.title).toBe("Photosynthesis - Wiki+plus");
  });
});

describe("AC2 — skip link and landmarks", () => {
  it("the skip link points at the page's <main>", () => {
    render(<SkipLink />);
    expect(
      screen.getByRole("link", { name: "Skip to content" }),
    ).toHaveAttribute("href", `#${MAIN_CONTENT_ID}`);
  });

  it.each([
    ["home", () => <HomePage />],
    ["contribute", () => <ContributePage />],
    ["recent", () => <RecentFeedView />],
    ["watchlist", () => <WatchlistView />],
  ])(
    "%s has exactly one <main>, focusable, with the header outside it",
    async (_name, page) => {
      render(page());
      const main = await screen.findByRole("main");
      expect(screen.getAllByRole("main")).toHaveLength(1);
      expect(main).toHaveAttribute("id", MAIN_CONTENT_ID);
      expect(main).toHaveAttribute("tabindex", "-1");
      expect(main).not.toContainElement(screen.getByRole("banner"));
      expect(main.querySelector("footer")).toBeNull();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      await act(async () => {}); // let the page's own reads settle inside act()
    },
  );
});

describe("AC3 — the footer leads somewhere", () => {
  it("links to recent curations, How it works, and the data notice, beside the skin toggle", () => {
    render(<SiteFooter />);
    const footer = screen.getByRole("contentinfo");
    const links = within(footer)
      .getAllByRole("link")
      .map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["Recent curations", "/recent"],
      ["How it works", "/about"],
      ["About your data", "/about/data"],
    ]);
    expect(within(footer).getAllByRole("button")).toHaveLength(1);
  });
});

describe("AC4 — the feeds say what they are and how to move", () => {
  it("names the current feed as the visible <h1> and links to the other one", async () => {
    render(<RecentFeedView />);
    const nav = await screen.findByRole("navigation", {
      name: "Curation feeds",
    });
    const current = within(nav).getByRole("link", { name: "Recent curations" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Recent curations",
    );
    const other = within(nav).getByRole("link", { name: "Your watchlist" });
    expect(other).toHaveAttribute("href", "/watchlist");
    expect(other).not.toHaveAttribute("aria-current");
    await act(async () => {});
  });

  it("puts the curator's note first, and whose video it is last", async () => {
    store.listRecentCurations.mockResolvedValue({
      items: [clip("a"), clip("b", { held: true })],
      nextCursor: null,
    });
    render(<RecentFeedView />);
    const [published, held] = await screen.findAllByRole("article");
    const inOrder = (item: HTMLElement, texts: (string | RegExp)[]) => {
      const parts = texts.map((text) => within(item).getByText(text));
      for (const [i, part] of parts.slice(1).entries())
        expect(
          parts[i].compareDocumentPosition(part) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          `${texts[i + 1]} comes after ${texts[i]}`,
        ).toBeTruthy();
    };
    const card = (id: string) => [
      "Curator note",
      `Note for ${id}`,
      "Ragesoss",
      /explainer/i,
      "Maker",
    ];
    inOrder(published, ["Clip a", ...card("a")]);
    // What a reader has to know before they take the note as vouched for comes before it.
    inOrder(held, ["Clip b", "In review · not yet vouched", ...card("b")]);
  });

  it("Next goes to the following curation's play button, then to the end; Previous goes back", async () => {
    store.listRecentCurations.mockResolvedValue({
      items: [clip("a"), clip("b")],
      nextCursor: null,
    });
    const user = userEvent.setup();
    render(<RecentFeedView />);
    const [first, second] = await screen.findAllByRole("article");

    // The first item has nothing before it.
    expect(
      within(first).queryByRole("button", { name: "Previous curation" }),
    ).toBeNull();
    await user.click(
      within(first).getByRole("button", { name: "Next curation" }),
    );
    expect(
      within(second).getByRole("button", { name: "Play: Clip b" }),
    ).toHaveFocus();

    // From the last item, Next reaches the end panel, whose first control takes focus.
    await user.click(
      within(second).getByRole("button", { name: "Next curation" }),
    );
    expect(screen.getByText("You're all caught up.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to top" })).toHaveFocus();

    await user.click(
      within(second).getByRole("button", { name: "Previous curation" }),
    );
    expect(
      within(first).getByRole("button", { name: "Play: Clip a" }),
    ).toHaveFocus();
  });
});

describe("The end of what a feed has loaded (AC4, AC25)", () => {
  const tail = (name: string) => screen.getByRole("button", { name });

  it("takes a reader who is waiting there on to the first new curation", async () => {
    store.listRecentCurations.mockResolvedValueOnce({
      items: [clip("a")],
      nextCursor: "more",
    });
    let arrive!: (page: unknown) => void;
    store.listRecentCurations.mockReturnValueOnce(
      new Promise((resolve) => (arrive = resolve)),
    );
    const user = userEvent.setup();
    render(<RecentFeedView />);
    await screen.findByRole("article");
    await user.click(tail("Show more curations"));
    // It stays the same button, and pressing it again asks for nothing more.
    expect(tail("Loading more curations…")).toHaveFocus();
    await user.click(tail("Loading more curations…"));
    expect(store.listRecentCurations).toHaveBeenCalledTimes(2);
    await act(async () =>
      arrive({ items: [clip("b"), clip("c")], nextCursor: null }),
    );
    expect(tail("Play: Clip b")).toHaveFocus();
  });

  it("leaves a reader who is elsewhere alone", async () => {
    store.listRecentCurations.mockResolvedValueOnce({
      items: [clip("a")],
      nextCursor: "more",
    });
    let arrive!: (page: unknown) => void;
    store.listRecentCurations.mockReturnValueOnce(
      new Promise((resolve) => (arrive = resolve)),
    );
    const user = userEvent.setup();
    render(<RecentFeedView />);
    await screen.findByRole("article");
    await user.click(tail("Show more curations"));
    act(() => screen.getByRole("link", { name: "Your watchlist" }).focus());
    await act(async () => arrive({ items: [clip("b")], nextCursor: null }));
    expect(screen.getByRole("link", { name: "Your watchlist" })).toHaveFocus();
  });

  it("says when more can't be loaded, and tries again with the same button", async () => {
    store.listRecentCurations.mockResolvedValueOnce({
      items: [clip("a")],
      nextCursor: "more",
    });
    store.listRecentCurations.mockRejectedValueOnce(new Error("offline"));
    store.listRecentCurations.mockResolvedValueOnce({
      items: [],
      nextCursor: null,
    });
    const user = userEvent.setup();
    render(<RecentFeedView />);
    await screen.findByRole("article");
    await user.click(tail("Show more curations"));
    expect(
      await screen.findByText("Couldn't load more curations."),
    ).toBeInTheDocument();
    expect(tail("Try again")).toHaveFocus();
    // Nothing more came after all: the end, and the focus is still there.
    await user.click(tail("Try again"));
    expect(await screen.findByText("You're all caught up.")).toBeVisible();
    expect(tail("Back to top")).toHaveFocus();
  });
});

describe("AC18 — a real curation on the home page", () => {
  it("shows the newest curation: it plays in place, keeps its trust signals, and links to its topic", async () => {
    store.listRecentCurations.mockResolvedValue({
      items: [clip("z", { stanceModifier: undefined })],
      nextCursor: null,
    });
    const user = userEvent.setup();
    render(<HomePage />);
    const card = await screen.findByRole("region", { name: "Latest curation" });
    expect(store.listRecentCurations).toHaveBeenCalledWith({ limit: 1 });

    // Nothing from the platform's player loads until the reader asks for it.
    expect(card.querySelector("iframe")).toBeNull();
    expect(within(card).getByText("Explainer")).toBeInTheDocument();
    expect(within(card).getByText("Accurate")).toBeInTheDocument();
    expect(within(card).getByText("Note for z")).toBeInTheDocument();
    expect(
      within(card).getByRole("link", { name: /context by Ragesoss/ }),
    ).toBeInTheDocument();
    expect(
      within(card)
        .getByRole("link", { name: /See it on Photosynthesis/ })
        .getAttribute("href"),
    ).toMatch(/^\/topic\/Photosynthesis\/?$/);

    await user.click(
      within(card).getByRole("button", { name: "Play: Clip z" }),
    );
    expect(card.querySelector("iframe")?.getAttribute("src")).toContain(
      "/embed/z",
    );
  });

  it.each([
    [
      "nothing is curated yet",
      () => Promise.resolve({ items: [], nextCursor: null }),
    ],
    ["the read fails", () => Promise.reject(new Error("DB down"))],
  ])("leaves no gap and no error when %s", async (_name, read) => {
    store.listRecentCurations.mockImplementation(read);
    render(<HomePage />);
    await screen.findByText(/No topics curated yet/);
    expect(
      screen.queryByRole("region", { name: "Latest curation" }),
    ).toBeNull();
    expect(screen.queryByText(/couldn't/i)).toBeNull();
    // The intro itself still stands, with its way onward.
    expect(
      within(screen.getByRole("main")).getByRole("link", {
        name: "How it works",
      }),
    ).toBeInTheDocument();
  });
});

describe("AC14 — the home page's topic list can be retried", () => {
  it("Try again re-reads the list and moves focus to its heading", async () => {
    store.listCuratedTopics.mockRejectedValueOnce(new Error("DB down"));
    store.listCuratedTopics.mockResolvedValueOnce([
      {
        qid: "Q11982",
        title: "Photosynthesis",
        description: "",
        stats: { videos: 1, creators: 1, curators: 1 },
      },
    ]);
    const user = userEvent.setup();
    render(<HomePage />);
    expect(
      await screen.findByText("Couldn't load topics — please refresh."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("link", { name: /^Photosynthesis/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't load topics/)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Recently curated" }),
    ).toHaveFocus();
  });
});

describe("Contributor profile — a failed read is not a missing person", () => {
  it("says the profile couldn't be loaded, and Try again loads it", async () => {
    pathname = "/contributor/Ragesoss/";
    store.getContributorByUsername.mockRejectedValueOnce(new Error("DB down"));
    store.getContributorByUsername.mockResolvedValueOnce({
      id: 9,
      username: "Ragesoss",
    });
    store.listClipsByContributor.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<ProfileView />);
    expect(
      await screen.findByRole("heading", {
        name: "Couldn't load this profile",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("No such contributor")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { name: "Ragesoss" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Ragesoss - Wiki+plus");
  });

  it("confirms what a curator changes on their own profile, and keeps their place", async () => {
    pathname = "/contributor/TestCurator/";
    store.getContributorByUsername.mockResolvedValue({
      id: 1,
      username: "TestCurator",
    });
    store.listClipsByContributor.mockResolvedValue([
      clip("a", { curatorId: 1 }),
      clip("b", { curatorId: 1 }),
    ]);
    store.updateClip.mockImplementation(async (id: string, patch: object) =>
      clip(id, { curatorId: 1, ...patch }),
    );
    store.deleteClip.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<ProfileView />);

    const [edit] = await screen.findAllByRole("button", { name: /^Edit/ });
    await user.click(edit);
    await user.type(screen.getByPlaceholderText(/Separate fact/), " More.");
    await user.click(screen.getByRole("checkbox"));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /Save changes/,
      }),
    );
    const message = await screen.findByRole("region", {
      name: "Status message",
    });
    expect(message).toHaveTextContent("Saved. Your changes are live.");
    expect(edit).toHaveFocus();

    await user.click(screen.getAllByRole("button", { name: /^Delete/ })[0]);
    await user.click(screen.getByRole("button", { name: "Delete clip" }));
    await waitFor(() =>
      expect(message).toHaveTextContent(
        "Deleted. Your curation is off this topic.",
      ),
    );
    // On to the next row, and with none left, to the list's heading.
    expect(screen.getByRole("button", { name: "Play: Clip b" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: /^Delete/ }));
    await user.click(screen.getByRole("button", { name: "Delete clip" }));
    await waitFor(() =>
      expect(document.activeElement?.id).toBe("profile-list-heading"),
    );
  });

  it("badges use the first letter or number of a name", () => {
    expect(nameInitial("@ragesoss")).toBe("R");
    expect(nameInitial("Élodie")).toBe("É");
    expect(nameInitial("  42nd")).toBe("4");
    expect(nameInitial("@")).toBe("@");
  });
});

describe("AC23 — /contribute", () => {
  async function fillAndSubmit(
    user: ReturnType<typeof userEvent.setup>,
    qid = "q146",
    link = "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  ) {
    render(<ContributePage />);
    await user.type(screen.getByLabelText("Topic Wikidata QID"), qid);
    await user.type(screen.getByLabelText("Video URL"), link);
    await user.type(screen.getByLabelText(/Context note/), "Mostly fact.");
    await user.click(screen.getByRole("button", { name: "Add clip" }));
  }

  it("points to the topic page as the easier way", () => {
    render(<ContributePage />);
    expect(screen.getByText(/easiest way to add a video/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find a topic" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("saves the topic under its article title, never the raw ID, then offers what to do next", async () => {
    // The article was renamed. The record still has the old title, and another article can have that one by now.
    qidToTitle.mockResolvedValue("House cat");
    store.upsertTopic.mockResolvedValue({ qid: "Q146", title: "Cat" });
    const user = userEvent.setup();
    await fillAndSubmit(user);
    const done = await screen.findByRole("heading", { name: "Clip added." });
    expect(done).toHaveFocus();
    expect(store.upsertTopic).toHaveBeenCalledWith({
      qid: "Q146",
      title: "House cat",
    });
    expect(store.addClip).toHaveBeenCalledWith(
      expect.objectContaining({
        topicQid: "Q146",
        contextNote: "Mostly fact.",
        // No creator was given, and nothing pretends otherwise.
        creator: expect.objectContaining({
          handle: "",
          name: "Creator not resolved",
        }),
      }),
    );
    expect(
      screen.getByText("Your video and note are now on the House cat topic."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /View the topic/ }).getAttribute("href"),
    ).toMatch(/^\/topic\/House_cat\/?$/);
    expect(
      screen.getByRole("link", { name: "See recent curations" }),
    ).toHaveAttribute("href", "/recent");
    // Add another returns to the form for the same topic, ready for a new video.
    await user.click(screen.getByRole("button", { name: "Add another" }));
    expect(screen.getByLabelText("Topic Wikidata QID")).toHaveValue("q146");
    expect(screen.getByLabelText("Video URL")).toHaveValue("");
    expect(screen.getByLabelText(/Context note/)).toHaveValue("");
  });

  it.each([
    [
      "no article matches the ID",
      () => Promise.resolve(null),
      /No Wikipedia article matches/,
    ],
    [
      "Wikipedia can't be reached",
      () => Promise.reject(new Error("offline")),
      /Couldn't reach Wikipedia/,
    ],
  ])(
    "writes nothing and keeps the form when %s",
    async (_name, lookup, message) => {
      qidToTitle.mockImplementation(lookup);
      const user = userEvent.setup();
      await fillAndSubmit(user, "Q999999999");
      expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
      expect(store.upsertTopic).not.toHaveBeenCalled();
      expect(store.addClip).not.toHaveBeenCalled();
      expect(screen.getByLabelText(/Context note/)).toHaveValue("Mostly fact.");
      expect(screen.getByRole("button", { name: "Add clip" })).toHaveFocus();
    },
  );

  it("says so, too, when the title turns out to be another article's", async () => {
    qidToTitle.mockResolvedValue("House cat");
    store.upsertTopic.mockRejectedValue(new NoArticleError());
    const user = userEvent.setup();
    await fillAndSubmit(user);
    expect(
      (await screen.findAllByText(/No Wikipedia article matches/)).length,
    ).toBeGreaterThan(0);
    expect(store.addClip).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Context note/)).toHaveValue("Mostly fact.");
  });

  it("refuses text that isn't a Wikidata ID before any lookup", async () => {
    const user = userEvent.setup();
    await fillAndSubmit(user, "cats");
    expect(
      screen.getByText(/A topic Wikidata QID is required/),
    ).toBeInTheDocument();
    expect(qidToTitle).not.toHaveBeenCalled();
  });

  it("says what to do with a short share link", async () => {
    const user = userEvent.setup();
    await fillAndSubmit(user, "q146", "https://vm.tiktok.com/ZMh1abcd2/");
    expect(screen.getByText(/^This is a short share link/)).toBeInTheDocument();
    expect(store.addClip).not.toHaveBeenCalled();
  });
});
