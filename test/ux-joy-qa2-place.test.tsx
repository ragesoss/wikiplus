import { fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { takePlace } from "@/lib/ui/historyEntry";
import { useReadingPlace } from "@/lib/ui/useReadingPlace";

// Coming back to a page that isn't finished yet (docs/specs/ux-joy-pass.md AC37; docs/TOPIC_PAGE_DESIGN.md,
// "Back to the same spot"). A topic's article comes from memory, its videos arrive after it, so the page is
// shorter at first than it was.

/** jsdom has no layout: how far down the window is, and how far down it can go. */
let height = 0;
let end = Infinity;
const goTo = (to: number) => {
  height = Math.max(0, Math.min(to, end));
};
/** The browser, putting the window back at the height it remembers, as far as the page reaches. */
const browserRestores = (to: number) => {
  goTo(to);
  fireEvent.scroll(window);
};
/** The reader, scrolling with a wheel or a finger. */
const readerScrolls = (to: number) => {
  fireEvent.wheel(window, { deltaY: to - height });
  fireEvent.touchMove(window);
  goTo(to);
  fireEvent.scroll(window);
};

beforeEach(() => {
  height = 0;
  end = Infinity;
  vi.spyOn(window, "scrollTo").mockImplementation(((to: ScrollToOptions) =>
    goTo(to.top!)) as typeof window.scrollTo);
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => height);
  vi.spyOn(
    document.documentElement,
    "scrollHeight",
    "get",
  ).mockImplementation(() => end + window.innerHeight);
  window.history.replaceState({ __NA: true }, "", "/page/");
  takePlace();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Goes back to a page that was left at height 3797. `spot`: how far down that place is now. */
function comeBack() {
  window.history.replaceState(
    { __NA: true, wikiplusPlace: { slug: "history", y: 3797 } },
    "",
    "/page/",
  );
  let spot: number | null = null;
  const { rerender } = renderHook(() =>
    useReadingPlace({ describe: () => ({}), locate: () => spot }),
  );
  return {
    pageShows: (pageEnd: number, spotNow: number | null) => {
      end = pageEnd;
      spot = spotNow;
      rerender();
    },
  };
}

describe("coming back to a page that is still filling up", () => {
  it("reaches the spot when the browser could only go as far as the page did", () => {
    const { pageShows } = comeBack();
    // The article is here, the videos above and between its sections aren't.
    pageShows(3634, 3038);
    expect(height).toBe(3038);
    browserRestores(3797);
    pageShows(5000, 3797);
    expect(height).toBe(3797);
  });

  it("leaves a reader alone who has scrolled on before the page knew the spot", () => {
    const { pageShows } = comeBack();
    pageShows(5000, null);
    readerScrolls(250);
    pageShows(9000, 5188);
    expect(height).toBe(250);
  });
});
