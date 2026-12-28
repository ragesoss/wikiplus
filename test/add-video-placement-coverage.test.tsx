import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { GeneralStrip } from "@/components/topic/GeneralStrip";
import type { Candidate, Clip } from "@/lib/data/types";

// ── QA coverage companion to add-video-placement.test.tsx. Locks the requirement edges the
// authored suite leaves open: the controls FOLLOW the curated tiles in the scroll row (the videos
// lead, the tools trail — leading only in the empty state as the discovery aid), the
// nothing-here render (the controls are the one next step, with no empty scroll row), and the
// group label travels inside the row item (a11y). ────────────────────────────────────────────────

function makeClip(over: Partial<Clip> = {}): Clip {
  return {
    id: "c1",
    topicQid: "Q11982",
    platform: "youtube",
    platformLabel: "YouTube",
    orientation: "horizontal",
    watchUrl: "https://www.youtube.com/watch?v=abc",
    embedUrl: "https://www.youtube-nocookie.com/embed/abc",
    thumbnailUrl: "https://i.ytimg.com/vi/abc/hqdefault.jpg",
    caption: "A curated overview",
    creator: { handle: "@cc", name: "CrashCourse", platform: "youtube" },
    contextNote: "A clear whole-topic introduction.",
    stance: "explainer",
    accuracyFlag: "accurate",
    general: true,
    upvotes: 3,
    curatedBy: "@sage",
    createdAt: new Date().toISOString(),
    ...over,
  };
}

function renderStrip(
  props: Partial<React.ComponentProps<typeof GeneralStrip>> = {}
) {
  return render(
    <GeneralStrip
      topicTitle="Photosynthesis"
      generalClips={[makeClip()]}
      generalCandidates={[]}
      onPlay={vi.fn()}
      onPromote={vi.fn()}
      onDismiss={vi.fn()}
      onAdd={vi.fn()}
      signedIn
      {...props}
    />
  );
}

describe("GeneralStrip — ＋ Add video placement (QA coverage edges)", () => {
  it("Req4: the controls FOLLOW the scroll row — they come after the last curated peer tile in DOM order", () => {
    // Two curated general clips, no hero → both ride the scroll row as peer tiles. The controls
    // must come AFTER the curated peer tiles (the videos lead, the tools follow), not before them.
    renderStrip({
      generalClips: [
        makeClip({ id: "c1", caption: "First peer" }),
        makeClip({ id: "c2", caption: "Second peer" }),
      ],
    });
    const addBtn = screen.getByRole("button", { name: /Add video/i });
    const lastPeer = screen.getByText("Second peer");
    // DOCUMENT_POSITION_FOLLOWING on the last peer means the Add button comes AFTER it.
    expect(
      lastPeer.compareDocumentPosition(addBtn) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("Req3/empty: signed-in band with nothing in it keeps every control, after the line that says so", () => {
    // 0 curated, 0 candidates, not loading, signed in. The controls are the reader's one next step, so
    // they follow the honest heading (no error UI), and there is no empty list for a screen reader to enter.
    renderStrip({ generalClips: [], generalCandidates: [] });
    const line = screen.getByRole("heading", { name: "＋ No videos yet" });
    const controls = [
      screen.getByRole("link", { name: /Search TikTok/ }),
      screen.getByRole("link", { name: /Search YouTube/ }),
      screen.getByRole("button", { name: /Add video/i }),
    ];
    for (const control of controls)
      expect(
        line.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("a11y: the controls keep their group label inside the row item, and it is INSIDE the <ul>", () => {
    renderStrip();
    const group = screen.getByRole("group", {
      name: "Add videos from a source manually",
    });
    expect(group.closest("ul[role='list']")).not.toBeNull();
    expect(group.closest("li")).not.toBeNull();
  });

  it("a11y: the signed-in line names the ways to add a video, not where on screen they are", () => {
    renderStrip({ generalClips: [], generalCandidates: [] });
    const line = screen.getByText("Search a platform, or add one by link.");
    expect(line.textContent).not.toMatch(/below/i);
  });

  it("Req2 + curated: a marked-complete topic that still HAS curated clips renders the tiles but NO ＋ Add video", () => {
    // The TopicView gate only omits the whole band when suppressed AND nothing to show; a complete
    // topic with curated content still renders GeneralStrip (suppressed=true). Curated content stays
    // (never suppressed); the curator controls are gone.
    renderStrip({ suppressed: true });
    expect(screen.getByText("A curated overview")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add video/i })).toBeNull();
    expect(
      screen.queryByRole("group", { name: "Add videos from a source manually" })
    ).toBeNull();
  });
});
