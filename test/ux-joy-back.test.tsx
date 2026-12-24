import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { signIn } from "next-auth/react";
import { readdirSync } from "node:fs";
import { useLayoutEffect, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recentPageSize, type ContributorClip } from "@/lib/data/types";
import type { FullArticle } from "@/lib/wiki/article";

// Back to the same spot (docs/specs/ux-joy-pass.md AC37). What needs a real browser is in
// e2e/back-to-the-spot.spec.ts. Here: what is kept and when, what lets go of it, the topics that stay in
// memory, and the feeds.

const store = vi.hoisted(() => ({
  getTopicPage: vi.fn(),
  getTopicByTitle: vi.fn(),
  listCandidates: vi.fn(),
  upsertTopic: vi.fn(),
  votedClipIds: vi.fn(),
  isWatching: vi.fn(),
  listRecentCurations: vi.fn(),
  listWatchlistCurations: vi.fn(),
  listCuratedTopics: vi.fn(),
  getContributorByUsername: vi.fn(),
  listClipsByContributor: vi.fn(),
}));
const wikipedia = vi.hoisted(() => ({
  qidToTitle: vi.fn(),
  titleToQid: vi.fn(),
  resolvePage: vi.fn(),
  fetchFullArticle: vi.fn(),
}));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => window.location.pathname,
  useRouter: () => router,
}));
vi.mock("@/lib/wiki/article", () => wikipedia);
vi.mock("@/lib/data", async () => {
  const { buildDataMock } = await import("./helpers/data-mock");
  return { ...buildDataMock(), store };
});
vi.mock("@/lib/server/actions", () => ({
  listCuratedTopicsAction: async () => [],
}));

import AboutPage from "@/app/about/page";
import AboutDataPage from "@/app/about/data/page";
import ContributePage from "@/app/contribute/page";
import { ProfileView } from "@/app/contributor/ProfileView";
import HomePage from "@/app/page";
import { RecentFeedView } from "@/app/recent/RecentFeedView";
import { TopicView } from "@/app/topic/TopicView";
import { WatchlistView } from "@/app/watchlist/WatchlistView";
import { LoginPromptPanel } from "@/components/auth/LoginPrompt";
import { logIn } from "@/lib/auth/log-in";
import { keepPlace, takePlace } from "@/lib/ui/historyEntry";
import { useReadingPlace } from "@/lib/ui/useReadingPlace";
import { articleOf, recallTopic, rememberTopic } from "@/lib/wiki/recentTopics";

// jsdom has no layout, so these tests say where the window is.
let height = 0;
const scrollTo = vi.fn();
/** A scroll that didn't come from the page. */
const scroll = (to: number) => {
  height = to;
  fireEvent.scroll(window);
};

/** The history entry in front, with the router's own mark on it. */
const open = (address: string, state: object = {}) =>
  window.history.replaceState({ __NA: true, ...state }, "", address);
const kept = () => window.history.state?.wikiplusPlace;

beforeEach(() => {
  height = 0;
  scrollTo.mockReset().mockImplementation(({ top }: { top: number }) => {
    height = top;
  });
  vi.spyOn(window, "scrollTo").mockImplementation(scrollTo);
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => height);
  open("/page/");
  takePlace();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("what a history entry keeps", () => {
  it("a place, next to what the router keeps there", () => {
    open("/page/", { tree: "A" });
    keepPlace({ y: 5 });
    expect(window.history.state).toEqual({
      __NA: true,
      tree: "A",
      wikiplusPlace: { y: 5 },
    });
    expect(takePlace()).toEqual({ y: 5 });
  });

  it("nothing in an entry that isn't the router's, which would make it reload the page", () => {
    window.history.replaceState(null, "", "/page/#notes");
    keepPlace({ y: 5 });
    expect(window.history.state).toBeNull();
  });

  it("a place that the router drops on the way back is still there, for its page and its entry only", () => {
    const back = (page: string) => {
      open(page, { wikiplusPlace: { y: 40 } });
      window.dispatchEvent(
        new PopStateEvent("popstate", { state: window.history.state }),
      );
      open(page);
    };
    back("/page/");
    expect(takePlace()).toEqual({ y: 40 });
    // It is back in the entry, because the reader can leave again before the page has loaded.
    expect(kept()).toEqual({ y: 40 });
    open("/page/"); // A link to the same page.
    expect(takePlace()).toBeNull();

    back("/page/");
    open("/another/");
    expect(takePlace()).toBeNull();
  });

  it("an in-page link's entry gets the state of the page it is on, so the router knows it", () => {
    open("/page/", { tree: "A" });
    fireEvent.click(document.body);
    window.history.pushState(null, "", "/page/#notes");
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(window.history.state).toEqual({ __NA: true, tree: "A" });

    window.history.pushState(null, "", "/another/#notes");
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(window.history.state).toBeNull();
  });

  it("logging in takes the place along, to that page only", async () => {
    // The app starts over when the reader comes back, in a new entry.
    const comeBackTo = async (page: string) => {
      open(page);
      vi.resetModules();
      return import("@/lib/ui/historyEntry");
    };
    open("/page/?q=1", { wikiplusPlace: { y: 70 } });
    logIn();
    expect(signIn).toHaveBeenCalledWith("wikimedia", {
      callbackUrl: "/page/?q=1",
    });
    expect((await comeBackTo("/page/?q=1")).takePlace()).toEqual({ y: 70 });
    expect((await comeBackTo("/page/?q=1")).takePlace()).toBeNull();

    open("/page/?q=1", { wikiplusPlace: { y: 70 } });
    logIn();
    const elsewhere = await comeBackTo("/another/");
    open("/page/?q=1"); // A link there.
    expect(elsewhere.takePlace()).toBeNull();
  });
});

describe("Back from the login page without having logged in (AC28)", () => {
  /** Some browsers show the page again just as it was left, without loading it. */
  const comeBack = () =>
    fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));

  it("finds the login button ready again", () => {
    render(<LoginPromptPanel title="Log in" body="" />);
    const button = screen.getByRole("button", { name: /Log in with/ });
    fireEvent.click(button);
    expect(button).toHaveTextContent("Connecting…");
    expect(button).toBeDisabled();
    comeBack();
    expect(button).toHaveTextContent("Log in with Wikipedia");
    expect(button).toBeEnabled();
  });

  it("leaves no place behind for a later visit", () => {
    open("/page/", { wikiplusPlace: { y: 70 } });
    logIn();
    expect(sessionStorage).toHaveLength(1);
    comeBack();
    expect(sessionStorage).toHaveLength(0);
  });
});

describe("keeping the reader's place", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("is done when the window has been still, and right away on a click, which may be a link", () => {
    renderHook(() => useReadingPlace({ describe: () => ({ slug: "a" }) }));
    scroll(500);
    vi.advanceTimersByTime(200);
    scroll(600);
    vi.advanceTimersByTime(299);
    expect(kept()).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(kept()).toEqual({ slug: "a", y: 600 });

    height = 700;
    fireEvent.click(document.body);
    expect(kept()).toEqual({ slug: "a", y: 700 });
  });

  it("happens again after a click, which may have changed the page", () => {
    let slug = "a";
    renderHook(() => useReadingPlace({ describe: () => ({ slug }) }));
    fireEvent.click(document.body);
    slug = "b";
    vi.advanceTimersByTime(300);
    expect(kept()).toEqual({ slug: "b", y: 0 });
  });

  it("never writes to the entry of the page that comes next", () => {
    renderHook(() => useReadingPlace({ describe: () => ({}) }));
    scroll(500);
    open("/another/");
    vi.advanceTimersByTime(300);
    expect(kept()).toBeUndefined();
  });

  it("waits until the page has something to go by", () => {
    open("/page/", { wikiplusPlace: { y: 90 } });
    renderHook(() => useReadingPlace({ describe: () => null }));
    scroll(10);
    vi.advanceTimersByTime(300);
    expect(kept()).toEqual({ y: 90 });
  });
});

describe("holding the reader's place", () => {
  /** A page the reader comes back to. `spot` says where the place is now. */
  function comeBack() {
    vi.useFakeTimers();
    open("/page/", { wikiplusPlace: { slug: "a", y: 300 } });
    let spot: number | null = null;
    const onReturn = vi.fn();
    const { rerender } = renderHook(() =>
      useReadingPlace({
        describe: () => (spot === null ? null : {}),
        onReturn,
        locate: () => spot,
      }),
    );
    return {
      onReturn,
      moveSpot: (to: number) => {
        spot = to;
        rerender();
      },
    };
  }

  it("starts when the page can tell where it is, and follows it", () => {
    const { onReturn, moveSpot } = comeBack();
    expect(onReturn.mock.calls).toEqual([[{ slug: "a", y: 300 }]]);
    expect(scrollTo).not.toHaveBeenCalled();
    moveSpot(900);
    expect(height).toBe(900);
    moveSpot(1250);
    expect(height).toBe(1250);
  });

  it("corrects the browser, which goes by the old height", () => {
    const { moveSpot } = comeBack();
    moveSpot(900);
    scroll(300);
    expect(height).toBe(900);
  });

  it("ends when somebody scrolls to the very end of a page that is as long as it was", () => {
    const { moveSpot } = comeBack();
    moveSpot(900);
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(
      2000 + window.innerHeight,
    );
    scroll(2000);
    expect(height).toBe(2000);
  });

  it.each([
    ["a scroll", () => scroll(1000), 1000],
    ["a click", () => fireEvent.click(document.body), 900],
    ["a key", () => fireEvent.keyDown(document.body, { key: "Tab" }), 900],
    ["five seconds", () => vi.advanceTimersByTime(5000), 900],
  ])("ends with %s", (_, act, stays) => {
    const { moveSpot } = comeBack();
    moveSpot(900);
    act();
    moveSpot(1250);
    expect(height).toBe(stays);
  });

  it.each([
    ["the wheel", () => fireEvent.wheel(document.body, { deltaY: 40 })],
    ["a finger", () => fireEvent.touchMove(document.body)],
    ["the scrollbar", () => fireEvent.mouseDown(document.documentElement)],
    ["a click", () => fireEvent.click(document.body)],
    ["a key", () => fireEvent.keyDown(document.body, { key: "PageDown" })],
  ])(
    "never starts for a reader who moved on with %s while the page was loading",
    (_, act) => {
      const { moveSpot } = comeBack();
      act();
      scroll(250);
      vi.advanceTimersByTime(1000);
      moveSpot(900);
      expect(height).toBe(250);
      // Now that the page can tell, where they went is their place.
      vi.advanceTimersByTime(300);
      expect(kept()).toEqual({ y: 250 });
    },
  );

  it("goes on while the sideways swipe that went back runs out", () => {
    const { moveSpot } = comeBack();
    fireEvent.wheel(document.body, { deltaX: -60, deltaY: 4 });
    moveSpot(900);
    expect(height).toBe(900);
  });

  it("goes on when a button is pressed: only a click lets go", () => {
    const { moveSpot } = comeBack();
    moveSpot(900);
    fireEvent.mouseDown(document.body);
    moveSpot(1250);
    expect(height).toBe(1250);
  });

  it("goes on while the keys that went back are still down", () => {
    const { moveSpot } = comeBack();
    moveSpot(900);
    fireEvent.keyDown(document.body, { key: "Alt" });
    fireEvent.keyDown(document.body, { key: "ArrowLeft", repeat: true });
    moveSpot(1250);
    expect(height).toBe(1250);
  });

  it("waits longer than five seconds for a page that is still loading", () => {
    const { moveSpot } = comeBack();
    vi.advanceTimersByTime(20_000);
    moveSpot(900);
    expect(height).toBe(900);
  });

  it("keeps the browser's scroll anchoring out of it, until it ends", () => {
    const { moveSpot } = comeBack();
    moveSpot(900);
    expect(document.body.style.overflowAnchor).toBe("none");
    fireEvent.click(document.body);
    expect(document.body.style.overflowAnchor).toBe("");
  });
});

describe("a page that wasn't left before", () => {
  const show = (use: typeof useReadingPlace) => {
    const onReturn = vi.fn();
    renderHook(() => use({ describe: () => ({}), onReturn, locate: () => 9 }));
    expect(onReturn).not.toHaveBeenCalled();
  };

  it("starts at the very top when a link opened it", async () => {
    vi.resetModules();
    const { useReadingPlace: use } = await import("@/lib/ui/useReadingPlace");
    // The browser opened this one, and the reader was quicker than the app.
    height = 50;
    show(use);
    expect(height).toBe(50);

    open("/another/");
    height = 38;
    show(use);
    expect(height).toBe(0);
  });

  it("stays where the address says", () => {
    show(useReadingPlace);
    open("/another/#notes");
    height = 700;
    show(useReadingPlace);
    expect(height).toBe(700);
  });
});

describe("every page", () => {
  const pages: Record<string, () => ReactElement | Promise<ReactElement>> = {
    "": () => <HomePage />,
    about: () => AboutPage({}),
    "about/data": () => <AboutDataPage />,
    contribute: () => <ContributePage />,
    "contributor/[username]": () => <ProfileView />,
    recent: () => <RecentFeedView />,
    "topic/[[...slug]]": () => <TopicView />,
    watchlist: () => <WatchlistView />,
  };
  beforeEach(() => {
    answerForCat();
    store.listCuratedTopics.mockResolvedValue([]);
    store.getContributorByUsername.mockResolvedValue(null);
    for (const list of [
      store.listRecentCurations,
      store.listWatchlistCurations,
    ])
      list.mockResolvedValue({ items: [clip(1)], nextCursor: null });
  });

  it("is in this list", () => {
    const files = readdirSync("app", { recursive: true }).map(String);
    const routes = files.filter((file) => /(^|\/)page\.tsx$/.test(file));
    expect(Object.keys(pages)).toEqual(
      routes.map((file) => file.replace(/\/?page\.tsx$/, "")).sort(),
    );
  });

  it.each(Object.entries(pages))(
    "keeps the reader's place: /%s",
    async (route, page) => {
      open(`/${route.replace(/\[.*\]/, "Cat")}`);
      render(await page());
      await waitFor(() => {
        fireEvent.click(document.body);
        expect(kept()).toMatchObject({ y: 0 });
      });
    },
  );
});

const articleOn = (title: string): FullArticle => ({
  title,
  displayTitle: title,
  url: `https://en.wikipedia.org/wiki/${title}`,
  styleCss: "",
  lead: { title, url: "", leadHtml: "<p>The lead paragraph.</p>" },
  sections: [
    { slug: "history", title: "History", level: 2, html: "<p>Then.</p>" },
    { slug: "uses", title: "Uses", level: 2, html: "<p>Now.</p>" },
  ],
});
const topic = (title: string) => ({
  qid: "Q1",
  canonicalTitle: title,
  displayTitle: title,
});

const clip = (n: number) =>
  ({
    id: `v${n}`,
    topicQid: "Q1",
    topicTitle: "Cat",
    platform: "youtube",
    platformLabel: "YouTube",
    orientation: "horizontal",
    watchUrl: `https://www.youtube.com/watch?v=v${n}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/v${n}`,
    caption: `Video ${n}`,
    creator: { handle: "@maker", name: "Maker", platform: "youtube" },
    contextNote: "A note.",
    stance: "explainer",
    accuracyFlag: "accurate",
    curatedBy: "Ragesoss",
    upvotes: 0,
  }) as unknown as ContributorClip;

/** What the server and Wikipedia say about a topic without videos. */
function answerForCat() {
  for (const fn of [...Object.values(store), ...Object.values(wikipedia)])
    fn.mockReset();
  router.replace.mockReset();
  store.getTopicByTitle.mockResolvedValue(null);
  store.getTopicPage.mockResolvedValue({
    topic: { qid: "Q1", title: "Cat" },
    clips: [],
    dismissedKeys: [],
  });
  store.listCandidates.mockResolvedValue([]);
  store.isWatching.mockResolvedValue(false);
  wikipedia.resolvePage.mockResolvedValue(topic("Cat"));
  wikipedia.fetchFullArticle.mockResolvedValue(articleOn("Cat"));
}

describe("the topics this tab showed last", () => {
  it("are six, and going back to one makes it the last", () => {
    for (const title of ["A", "B", "C", "D", "E", "F"])
      rememberTopic(topic(title));
    rememberTopic(topic("A"));
    rememberTopic(topic("G"));
    expect(recallTopic("B")).toBeNull();
    expect(recallTopic("A")?.topic).toEqual(topic("A"));
    expect(recallTopic("G")).not.toBeNull();
    expect(recallTopic(null)).toBeNull();
  });

  it("are asked for once, and again after a failure", async () => {
    rememberTopic(topic("A"));
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(articleOn("A"));
    const both = [articleOf(topic("A"), load), articleOf(topic("A"), load)];
    await expect(both[0]).rejects.toThrow("offline");
    await expect(both[1]).rejects.toThrow("offline");
    expect(load).toHaveBeenCalledTimes(1);
    await articleOf(topic("A"), load);
    await articleOf(topic("A"), load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(recallTopic("A")?.article).toEqual(articleOn("A"));
  });
});

describe("the topic page", () => {
  beforeEach(answerForCat);

  it("shows a topic it had a moment ago at once, and reads only its videos again", async () => {
    open("/topic/Cat/");
    const first = render(<TopicView />);
    await screen.findByRole("heading", { level: 1, name: "Cat" });
    first.unmount();

    render(<TopicView />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Cat" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(store.getTopicPage).toHaveBeenCalledTimes(2));
    expect(wikipedia.resolvePage).toHaveBeenCalledTimes(1);
    expect(wikipedia.fetchFullArticle).toHaveBeenCalledTimes(1);
  });

  it("goes on with the same request when its address is corrected", async () => {
    let arrive = (_: FullArticle) => {};
    wikipedia.fetchFullArticle.mockReturnValue(
      new Promise<FullArticle>((ok) => (arrive = ok)),
    );
    open("/topic/cat/");
    const typed = render(<TopicView />);
    await waitFor(() =>
      expect(router.replace.mock.calls).toEqual([["/topic/Cat/"]]),
    );
    // What the router does then: the page opens anew at the right address.
    typed.unmount();
    open("/topic/Cat/");
    render(<TopicView />);
    await act(async () => arrive(articleOn("Cat")));
    await screen.findByRole("heading", { level: 1, name: "Cat" });
    expect(wikipedia.resolvePage).toHaveBeenCalledTimes(1);
    expect(wikipedia.fetchFullArticle).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("shows an article that comes in while the page is being put together", async () => {
    // It arrives after the page was first rendered and before its effects run.
    let arrive = () => {};
    const load = () =>
      ({
        then: (got: (article: FullArticle) => FullArticle) =>
          new Promise((ok) => (arrive = () => ok(got(articleOn("Cat"))))),
      }) as unknown as Promise<FullArticle>;
    const Meanwhile = () => {
      useLayoutEffect(() => arrive(), []);
      return null;
    };
    rememberTopic(topic("Cat"));
    void articleOf(topic("Cat"), load);
    open("/topic/Cat/");
    render(
      <>
        <TopicView />
        <Meanwhile />
      </>,
    );
    expect(recallTopic("Cat")?.article).not.toBeNull();
    await screen.findByRole("heading", { level: 1, name: "Cat" });
  });

  it("looks up another address, also after a topic it remembers", async () => {
    rememberTopic(topic("Cat"));
    open("/topic/Cat/");
    const { rerender } = render(<TopicView />);
    await waitFor(() => expect(store.getTopicPage).toHaveBeenCalled());
    expect(wikipedia.resolvePage).not.toHaveBeenCalled();
    open("/topic/Dog/");
    rerender(<TopicView />);
    await waitFor(() =>
      expect(wikipedia.resolvePage).toHaveBeenCalledWith("Dog"),
    );
  });

  it("still corrects the address of a topic it remembers", async () => {
    wikipedia.resolvePage.mockResolvedValue(topic("Calvin cycle"));
    rememberTopic(topic("Calvin cycle"));
    open("/topic/Calvin%20cycle/");
    render(<TopicView />);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/topic/Calvin_cycle/"),
    );
  });

  it("opens the sections a phone had open, before the page is painted", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query === "(max-width: 767px)",
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    rememberTopic(topic("Cat"));
    await articleOf(topic("Cat"), async () => articleOn("Cat"));
    open("/topic/Cat/", { wikiplusPlace: { open: ["uses"], y: 0 } });
    render(<TopicView />);
    const sections = ["History", "Uses"].map((name) =>
      screen.getByRole("button", { name }).getAttribute("aria-expanded"),
    );
    expect(sections).toEqual(["false", "true"]);
    await waitFor(() => expect(store.getTopicPage).toHaveBeenCalled());
  });
});

describe("the feeds", () => {
  const clips = (count: number) =>
    Array.from({ length: count }, (_, i) => clip(i));
  /** The feed's own scroller. */
  const track = async () =>
    (await screen.findByRole("article", { name: /^Video 0 / })).closest("ol")!;

  beforeEach(() => {
    store.listRecentCurations.mockReset();
    // Every item is one window tall.
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(
      function (this: HTMLElement) {
        return 100 * [...(this.parentElement?.children ?? [])].indexOf(this);
      },
    );
  });

  it("keep the video in the window, and ask for enough to come back to it", async () => {
    store.listRecentCurations.mockResolvedValue({
      items: clips(41),
      nextCursor: null,
    });
    open("/recent/");
    const first = render(<RecentFeedView />);
    const feed = await track();
    expect(store.listRecentCurations.mock.calls[0][0].limit).toBeUndefined();
    feed.scrollTop = 2904;
    fireEvent.click(feed);
    expect(kept()).toMatchObject({ item: "v29", above: 29 });
    first.unmount();

    render(<RecentFeedView />);
    expect((await track()).scrollTop).toBe(2900);
    expect(store.listRecentCurations).toHaveBeenLastCalledWith({ limit: 41 });
  });

  it("start at the top when the video is gone", async () => {
    store.listRecentCurations.mockResolvedValue({
      items: clips(12),
      nextCursor: null,
    });
    open("/recent/", { wikiplusPlace: { item: "gone", above: 5, y: 0 } });
    render(<RecentFeedView />);
    expect((await track()).scrollTop).toBe(0);
  });

  it("get no more than 120 videos in one go, whatever the browser asks for", () => {
    expect(recentPageSize()).toBe(12);
    expect(recentPageSize(41)).toBe(41);
    expect(recentPageSize(1_000_000)).toBe(120);
    for (const nonsense of [0, -5, 1.5, NaN, Infinity, "9", null])
      expect(recentPageSize(nonsense as number)).toBe(12);
  });
});
