import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CandidateCard } from "@/components/topic/CandidateBits";
import { ProfileClipRow } from "@/components/profile/ProfileClipRow";
import { ClipCard } from "@/components/topic/ClipCard";
import { GeneralStrip } from "@/components/topic/GeneralStrip";
import { Infobox } from "@/components/topic/Infobox";
import { MobilePlayerDock } from "@/components/topic/MobilePlayerDock";
import { PinnedPlayer } from "@/components/topic/PinnedPlayer";
import { StripRow } from "@/components/topic/StripRow";
import { Toc, type TocEntry } from "@/components/topic/Toc";
import type { Candidate, Clip } from "@/lib/data/types";

// The Topic page's own pieces after the joy pass (docs/specs/ux-joy-pass.md): the contents list on phones
// (AC6), the General strip (AC7), empty topics (AC8, AC30), side-column cards (AC9), and the overview card
// (AC10). What needs a real layout (heights, snapping, overlap) is checked in a browser instead.

const creator = {
  handle: "@maker",
  name: "Maker",
  platform: "youtube" as const,
  url: "https://youtube.com/@maker",
};
const clip: Clip = {
  id: "1",
  topicQid: "Q1",
  platform: "youtube",
  platformLabel: "YouTube",
  orientation: "horizontal",
  watchUrl: "https://www.youtube.com/watch?v=AAAAAAAAAAA",
  embedUrl: "https://www.youtube-nocookie.com/embed/AAAAAAAAAAA",
  caption: "How it works",
  creator,
  contextNote: "A clear, careful overview.",
  stance: "explainer",
  accuracyFlag: "accurate",
  general: false,
  sectionSlug: "glycolysis",
  sectionLabel: "Glycolysis",
  curatedBy: "TestCurator",
  curatorId: 1,
  upvotes: 3,
  createdAt: "2026-01-01T00:00:00.000Z",
};
const suggestion: Candidate = {
  id: "cand_1",
  topicQid: "Q1",
  platform: "youtube",
  platformLabel: "YouTube",
  orientation: "horizontal",
  watchUrl: "https://www.youtube.com/watch?v=BBBBBBBBBBB",
  embedUrl: "https://www.youtube-nocookie.com/embed/BBBBBBBBBBB",
  caption: "Found by a search",
  creator,
  vetted: false,
  source: "YouTube",
  matchReason: "Mentions it",
  general: false,
  sectionSlug: "glycolysis",
  sectionLabel: "Glycolysis",
};

/** Answers media queries by hand: every query containing one of `matching` matches. */
function screenIs(...matching: string[]) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: matching.some((part) => query.includes(part)),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

describe("The contents list (AC6)", () => {
  const entries: TocEntry[] = [
    { slug: "__general", title: "General", level: 2, curated: 1, suggested: 0 },
    { slug: "one", title: "One", level: 2, curated: 2, suggested: 1 },
    { slug: "two", title: "Two", level: 3, curated: 0, suggested: 0 },
  ];
  const contents = () => screen.getByRole("navigation");

  it("starts closed on a phone, opens on a tap, and stays open after a jump", async () => {
    screenIs("max-width: 1023px");
    const onGo = vi.fn();
    render(<Toc entries={entries} currentSlug={null} onGo={onGo} />);
    const bar = screen.getByRole("button", { name: "Contents 2 sections" });
    expect(bar).toHaveAttribute("aria-expanded", "false");
    expect(within(contents()).queryByRole("link")).toBeNull();

    await userEvent.click(bar);
    expect(bar).toHaveAttribute("aria-expanded", "true");
    expect(bar).toHaveAttribute(
      "aria-controls",
      within(contents()).getByRole("list").id,
    );
    await userEvent.click(screen.getByRole("link", { name: /^One/ }));
    expect(onGo).toHaveBeenCalledWith("one");
    expect(bar).toHaveAttribute("aria-expanded", "true");
  });

  it("is a plain heading over an open list on a wide window", () => {
    render(<Toc entries={entries} currentSlug={null} onGo={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(within(contents()).getAllByRole("link")).toHaveLength(3);
  });

  it("counts in real plurals", () => {
    render(<Toc entries={entries} currentSlug={null} onGo={vi.fn()} />);
    expect(screen.getByTitle("1 curated video")).toBeInTheDocument();
    expect(screen.getByTitle("2 curated videos")).toBeInTheDocument();
    expect(screen.getByTitle("1 unvetted suggestion")).toBeInTheDocument();
  });

  it("isn't there when the article has no sections", () => {
    const { container } = render(
      <Toc entries={[]} currentSlug={null} onGo={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("The strip's buttons (AC7)", () => {
  /** jsdom has no layout, so the row's measures are set by hand. */
  function row(contentWidth: number, windowWidth = 1000) {
    render(
      <StripRow prefersReduced>
        <li>A card</li>
      </StripRow>,
    );
    const el = screen.getByRole("list");
    Object.defineProperties(el, {
      clientWidth: { value: windowWidth, configurable: true },
      scrollWidth: { value: contentWidth, configurable: true },
    });
    const scrollTo = (left: number) => {
      el.scrollLeft = left;
      fireEvent.scroll(el);
    };
    const scrollBy = vi.fn((to: ScrollToOptions) =>
      scrollTo(
        Math.min(
          contentWidth - windowWidth,
          Math.max(0, el.scrollLeft + to.left!),
        ),
      ),
    );
    el.scrollBy = scrollBy as unknown as typeof el.scrollBy;
    scrollTo(0);
    return { scrollTo, scrollBy };
  }
  const back = () => screen.queryByRole("button", { name: "Previous videos" });
  const forward = () => screen.queryByRole("button", { name: "More videos" });

  it("aren't there when everything fits", () => {
    row(1000);
    expect(back()).toBeNull();
    expect(forward()).toBeNull();
  });

  it("show only on a side with more to see, and move by most of one window", async () => {
    const { scrollBy } = row(3000);
    expect(back()).toBeNull();
    await userEvent.click(forward()!);
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 800, behavior: "auto" });
    expect(back()).toBeInTheDocument();
    expect(forward()).toBeInTheDocument();
    await userEvent.click(back()!);
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -800, behavior: "auto" });
    expect(back()).toBeNull();
  });

  it("hand the focus to each other when the pressed one leaves", async () => {
    row(1500);
    await userEvent.click(forward()!);
    expect(forward()).toBeNull();
    expect(back()).toHaveFocus();
    await userEvent.click(back()!);
    expect(back()).toBeNull();
    expect(forward()).toHaveFocus();
  });
});

describe("The strip's beginning (AC7)", () => {
  const items = (...names: string[]) => (
    <StripRow prefersReduced>
      {names.map((name) => (
        <li key={name}>{name}</li>
      ))}
    </StripRow>
  );
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  const snapping = () => screen.getByRole("list").style.scrollSnapType;

  it("lets go of the first item while another comes in ahead of it", async () => {
    const { rerender } = render(items("card"));
    expect(snapping()).toBe("");
    rerender(items("search buttons", "card"));
    expect(snapping()).toBe("none");
    await frame(); // The new item is laid out right after this one.
    expect(snapping()).toBe("none");
    await frame();
    expect(snapping()).toBe("");
  });

  it("goes on resting on an item when something comes in after it, or once the reader has moved on", () => {
    const { rerender } = render(items("card"));
    rerender(items("card", "another"));
    expect(snapping()).toBe("");
    const row = screen.getByRole("list");
    row.scrollLeft = 300;
    fireEvent.scroll(row);
    rerender(items("search buttons", "card", "another"));
    expect(snapping()).toBe("");
  });
});

describe("An empty General strip (AC8, AC30)", () => {
  const strip = (over: Partial<Parameters<typeof GeneralStrip>[0]> = {}) =>
    render(
      <GeneralStrip
        topicTitle="Cat"
        generalClips={[]}
        generalCandidates={[]}
        onPlay={vi.fn()}
        onPromote={vi.fn()}
        onDismiss={vi.fn()}
        onAdd={vi.fn()}
        {...over}
      />,
    );

  it("signed out: says it once and offers the login", async () => {
    const onJoin = vi.fn();
    strip({ onJoin });
    expect(screen.getByRole("heading")).toHaveTextContent("＋ No videos yet");
    expect(screen.getAllByText(/no videos/i)).toHaveLength(1);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Log in to curate videos for this topic",
      }),
    );
    expect(onJoin).toHaveBeenCalledTimes(1);
    // Nothing was found, so there is nothing to call unvetted, and no way to add a video.
    expect(screen.queryByText(/uncurated|not yet vetted/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Add video/ })).toBeNull();
  });

  it("signed in: offers the searches and adding by link, and no login", () => {
    strip({ signedIn: true, onJoin: vi.fn() });
    expect(screen.getByRole("link", { name: /Search TikTok/ })).toHaveAttribute(
      "href",
      expect.stringContaining("Cat"),
    );
    expect(
      screen.getByRole("link", { name: /Search YouTube/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "＋ Add video" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Log in/ })).toBeNull();
  });

  it("says only the general ones are missing when a section has a video", () => {
    strip({ signedIn: true, topicHasVideos: true });
    expect(screen.getByRole("heading")).toHaveTextContent(
      "＋ No general videos yet",
    );
    expect(
      screen.getByText(/Every video so far is tied to a section/),
    ).toBeInTheDocument();
  });

  it("gives the reason, and no buttons, when the article isn't in Wikidata", () => {
    strip({ signedIn: true, untracked: true, onJoin: vi.fn() });
    expect(
      screen.getByText(/This article isn't in Wikidata yet/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps the heading in place when the band's state changes, so focus on it survives", () => {
    const props = {
      topicTitle: "Cat",
      generalClips: [],
      onPlay: vi.fn(),
      onPromote: vi.fn(),
      onDismiss: vi.fn(),
      onAdd: vi.fn(),
    };
    const { rerender } = render(
      <GeneralStrip {...props} generalCandidates={[suggestion]} />,
    );
    const heading = screen.getByRole("heading");
    expect(heading).toHaveTextContent("＋ Suggested videos");
    rerender(<GeneralStrip {...props} generalCandidates={[]} />);
    expect(screen.getByRole("heading")).toBe(heading);
    expect(heading).toHaveTextContent("＋ No videos yet");
    rerender(
      <GeneralStrip
        {...props}
        generalClips={[{ ...clip, general: true }]}
        generalCandidates={[]}
      />,
    );
    expect(screen.getByRole("heading")).toBe(heading);
    expect(heading).toHaveTextContent("General videos");
  });
});

describe("Side-column cards (AC9)", () => {
  it("a curated card shows the title, as text, above the creator", () => {
    render(
      <ClipCard
        clip={clip}
        active={false}
        onPlay={vi.fn()}
        onGoToSection={vi.fn()}
      />,
    );
    const title = screen.getByText("How it works");
    expect(title.closest("a, button")).toBeNull();
    const maker = screen.getByRole("link", { name: /@maker|Maker/ });
    expect(
      title.compareDocumentPosition(maker) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("on a suggestion only the creator leads off the site", () => {
    render(
      <CandidateCard
        candidate={suggestion}
        active={false}
        onPlay={vi.fn()}
        onPromote={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByText("Found by a search").closest("a")).toBeNull();
    expect(
      screen.getAllByRole("link").map((a) => a.getAttribute("href")),
    ).toEqual([creator.url]);
  });
});

describe("A creator we know only by name (AC9)", () => {
  const nameOnly = { ...creator, handle: "", url: undefined };
  const theirs = { ...clip, creator: nameOnly };
  const found = { ...suggestion, creator: nameOnly };

  it("is credited by name in the strip and its hero card", () => {
    render(
      <GeneralStrip
        topicTitle="Cat"
        generalClips={[theirs, { ...theirs, id: "2" }]}
        generalCandidates={[found]}
        heroClipId="1"
        onPlay={vi.fn()}
        onPromote={vi.fn()}
        onDismiss={vi.fn()}
        onAdd={vi.fn()}
      />,
    );
    const credits = screen
      .getAllByText(/· YouTube$/)
      .map((line) => line.textContent);
    expect(credits.length).toBeGreaterThanOrEqual(2);
    expect(new Set(credits)).toEqual(new Set(["Maker · YouTube"]));
  });

  it("is credited by name in both players", async () => {
    render(
      <PinnedPlayer clip={{ ...found, embedUrl: "/v" }} onClose={vi.fn()} />,
    );
    render(
      <MobilePlayerDock kind="candidate" clip={found} onClose={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /See context/ }));
    expect(screen.getAllByText("Maker · YouTube")).toHaveLength(2);
  });

  it("isn't a link on a card or a profile when there is no address", () => {
    render(
      <ul>
        <li>
          <ClipCard
            clip={theirs}
            active={false}
            onPlay={vi.fn()}
            onGoToSection={vi.fn()}
          />
        </li>
        <li>
          <ProfileClipRow
            clip={{ ...theirs, topicTitle: "Cat" }}
            onPlay={vi.fn()}
          />
        </li>
      </ul>,
    );
    for (const place of screen.getAllByRole("listitem")) {
      const name = within(place).getByText("Maker");
      expect(name.closest("a")).toBeNull();
      expect(name.nextElementSibling).toHaveTextContent(/^YouTube$/);
    }
  });
});

describe("A video in review on its curator's page", () => {
  const row = (held?: true) =>
    render(
      <ProfileClipRow
        clip={{ ...clip, held, topicTitle: "Cat" }}
        onPlay={vi.fn()}
      />,
    );

  it("says so, above its chips and note", () => {
    row(true);
    const marking = screen.getByText("In review · not yet vouched");
    expect(
      marking.compareDocumentPosition(screen.getByText("Curator note")),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("and one that passed says nothing", () => {
    row();
    expect(screen.queryByText(/In review/)).toBeNull();
  });
});

describe("The overview card (AC10)", () => {
  const card = (suggestionCount: number, over = {}) =>
    render(
      <Infobox
        hasCurated={false}
        stats={{ videos: 0, creators: 0, curators: 0 }}
        suggestionCount={suggestionCount}
        onToggleWatch={vi.fn()}
        {...over}
      />,
    );

  it("counts one video in the singular", () => {
    const { unmount } = card(1);
    expect(screen.getByText("uncurated video")).toBeInTheDocument();
    unmount();
    card(5);
    expect(screen.getByText("uncurated videos")).toBeInTheDocument();
  });

  it("has no count when there is nothing to count, and keeps Watch", () => {
    card(0);
    expect(screen.queryByText("0")).toBeNull();
    expect(
      screen.getByRole("button", { name: /Watch topic/ }),
    ).toBeInTheDocument();
  });

  it("isn't there when it would be empty", () => {
    const { container } = card(0, { onToggleWatch: undefined });
    expect(container).toBeEmptyDOMElement();
  });
});
