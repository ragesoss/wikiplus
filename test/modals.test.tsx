import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PlayerModal } from "@/components/topic/PlayerModal";
import { CurateModal } from "@/components/topic/CurateModal";
import { AddModal } from "@/components/topic/AddModal";
import type { SubmitOutcome } from "@/components/topic/useCurateSubmit";
import type { Candidate, Clip } from "@/lib/data/types";

// The add-by-link metadata resolve runs through a server action (issue #64 — the recorded CORS
// decision). Mock it so the modal's resolved/failure/unsupported branches are exercised without a
// live network. Default: a clean YouTube resolve (state C). Per-test `mockResolvedValueOnce` covers
// the failure (state D) and unsupported (state G) arms.
const resolveOEmbed = vi.hoisted(() => vi.fn());
vi.mock("@/lib/embed/oembed", () => ({
  resolveOEmbedAction: resolveOEmbed,
}));

const sections = [
  { slug: "glycolysis", title: "Glycolysis" },
  { slug: "calvin-cycle", title: "Calvin cycle" },
];

// The modal `onSubmit` contract (issue #52 / D1): assemble-clip + consent → outcome.
type OnSubmit = (
  clip: Omit<Clip, "id" | "createdAt">,
  agreed: boolean
) => Promise<SubmitOutcome>;

// Default submit stub: resolves "added" so a successful publish closes the modal. Tests that
// need error/expired behavior pass their own typed stub.
const makeOk = () => vi.fn<OnSubmit>(async () => ({ outcome: "added" }));

// A full curated `Clip` fixture. `PlayerModal`'s prop type widened to the full `Clip` (issue #63 —
// the player now renders the curation block below the frame), so these tests build a complete clip;
// the per-test override sets the embed/caption/orientation the assertion reads.
function makeClip(over: Partial<Clip> = {}): Clip {
  return {
    id: "clip1",
    topicQid: "Q189603",
    platform: "youtube",
    platformLabel: "YouTube",
    orientation: "horizontal",
    watchUrl: "https://www.youtube.com/watch?v=abc",
    embedUrl: "https://www.youtube-nocookie.com/embed/abc",
    caption: "Clip",
    creator: { handle: "@x", name: "Creator X", platform: "youtube" },
    general: true,
    contextNote: "Solid explainer; minor caveat.",
    stance: "explainer",
    accuracyFlag: "accurate",
    curatedBy: "curatorX",
    createdAt: "2026-01-01T00:00:00Z",
    ...over,
  };
}

describe("PlayerModal (AC11 — embedded player, no host)", () => {
  it("creates the iframe ON OPEN with the youtube-nocookie src + autoplay", () => {
    render(
      <PlayerModal
        clip={makeClip({
          embedUrl: "https://www.youtube-nocookie.com/embed/abc",
          caption: "Clip",
          orientation: "horizontal",
        })}
        onClose={vi.fn()}
      />
    );
    const frame = screen.getByTitle("Clip") as HTMLIFrameElement;
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/abc?autoplay=1"
    );
  });

  it("is a labelled dialog and closes on Esc (AC21)", async () => {
    const onClose = vi.fn();
    render(
      <PlayerModal
        clip={makeClip({ embedUrl: "https://www.youtube-nocookie.com/embed/x", caption: "C", orientation: "horizontal" })}
        onClose={onClose}
      />
    );
    expect(screen.getByRole("dialog", { name: "Video player" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("CurateModal — Promote target (AC19 / CURATION §1–§5; D1)", () => {
  const cand: Candidate = {
    id: "cand1",
    topicQid: "Q189603",
    platform: "youtube",
    platformLabel: "YouTube",
    orientation: "horizontal",
    watchUrl: "https://www.youtube.com/watch?v=abc",
    embedUrl: "https://www.youtube-nocookie.com/embed/abc",
    caption: "Glycolysis Explained",
    creator: { handle: "@x", name: "Creator X", platform: "youtube" },
    vetted: false,
    source: "YouTube",
    matchReason: "match",
    general: false,
    sectionSlug: "glycolysis",
    sectionLabel: "Glycolysis",
  };

  function renderCurate(onSubmit: ReturnType<typeof makeOk> = makeOk(), onClose = vi.fn()) {
    render(
      <CurateModal candidate={cand} sections={sections} onClose={onClose} onSubmit={onSubmit} />
    );
    return { onSubmit, onClose };
  }

  it("renders the closed STANCE enum labels (incl. Myth-busting; no 'Documentary')", () => {
    renderCurate();
    const stance = screen.getByRole("combobox", { name: "Stance" });
    const opts = within(stance).getAllByRole("option").map((o) => o.textContent);
    expect(opts).toEqual([
      "Explainer",
      "Short",
      "Demonstration",
      "Classroom",
      "Opinion",
      "Myth-busting",
      "Personal experiment",
    ]);
    expect(opts).not.toContain("Documentary");
  });

  it("renders the closed ACCURACY enum labels (no free-text 'Anecdotal')", () => {
    renderCurate();
    const acc = screen.getByRole("combobox", { name: "Accuracy" });
    const opts = within(acc).getAllByRole("option").map((o) => o.textContent);
    expect(opts).toEqual([
      "Accurate",
      "Accurate, with a caveat",
      "Primary footage",
      "Opinion",
      "Mixed",
      "Misleading",
      "Inaccurate",
    ]);
    expect(opts).not.toContain("Anecdotal");
  });

  it("populates the Section select with General + article sections, defaulting to the candidate section", () => {
    renderCurate();
    const sel = screen.getByRole("combobox", { name: "Section" }) as HTMLSelectElement;
    const opts = within(sel).getAllByRole("option").map((o) => o.textContent);
    expect(opts).toEqual(["General", "Glycolysis", "Calvin cycle"]);
    expect(sel.value).toBe("glycolysis");
  });

  // ── D1: the required CC BY-SA agreement (AC6 / CURATION §5.3 verbatim strings). ──
  it("shows the always-visible license statement VERBATIM (CURATION §5.3)", () => {
    renderCurate();
    expect(
      screen.getByText("Your context note will be released under CC BY-SA 4.0.")
    ).toBeInTheDocument();
  });

  it("renders the required agreement checkbox VERBATIM, unchecked on open (AC6)", () => {
    renderCurate();
    const box = screen.getByRole("checkbox", {
      name: "I agree to release my context note under CC BY-SA 4.0.",
    }) as HTMLInputElement;
    expect(box.checked).toBe(false);
  });

  it("disables publish until note AND agreement are both present (AC6/AC10)", async () => {
    renderCurate();
    const publish = screen.getByRole("button", { name: /Publish curation/ });
    expect(publish).toBeDisabled();

    // Note alone is not enough.
    await userEvent.type(screen.getByRole("textbox"), "A real context note.");
    expect(publish).toBeDisabled();

    // Agreement + note → enabled.
    await userEvent.click(screen.getByRole("checkbox"));
    expect(publish).toBeEnabled();
  });

  it("publishes once preconditions are met: calls onSubmit with the assembled clip + agreed=true, then closes (AC1/AC11)", async () => {
    const onSubmit = makeOk();
    const onClose = vi.fn();
    renderCurate(onSubmit, onClose);
    await userEvent.type(screen.getByRole("textbox"), "Solid explainer; minor caveat.");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: /Publish curation/ }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const [clip, agreed] = onSubmit.mock.calls[0];
    expect(agreed).toBe(true);
    expect(clip).toMatchObject({
      topicQid: "Q189603",
      platform: "youtube",
      watchUrl: "https://www.youtube.com/watch?v=abc",
      contextNote: "Solid explainer; minor caveat.",
      stance: "explainer",
      accuracyFlag: "accurate",
      general: false,
      sectionSlug: "glycolysis",
      sectionLabel: "Glycolysis",
    });
    // The client supplies NO attribution / license (the boundary owns both — C AC6 / D1 §3.5).
    expect(clip.curatedBy).toBeUndefined();
    expect(clip.noteLicense).toBeUndefined();
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the modal OPEN on a server error with the note intact, no false 'saved' (AC11)", async () => {
    const onSubmit = vi.fn<OnSubmit>(async () => {
      throw new Error("DB down");
    });
    const onClose = vi.fn();
    renderCurate(onSubmit, onClose);
    await userEvent.type(screen.getByRole("textbox"), "My note text.");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: /Publish curation/ }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/Couldn.t publish/);
    // The typed note is preserved (the modal stayed mounted).
    expect(screen.getByRole("textbox")).toHaveValue("My note text.");
    // Publish returns to idle so the curator can retry.
    expect(screen.getByRole("button", { name: /Publish curation/ })).toBeEnabled();
  });

  it("stays OPEN with the note when the login ran out, and offers a login from a new tab (ux-joy-pass AC28)", async () => {
    const onSubmit = vi
      .fn<OnSubmit>()
      .mockResolvedValueOnce({ outcome: "expired" })
      .mockResolvedValueOnce({ outcome: "added" });
    const onClose = vi.fn();
    renderCurate(onSubmit, onClose);
    await userEvent.type(screen.getByRole("textbox"), "note");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: /Publish curation/ }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toHaveValue("note");
    // Calm, not a failure; and the focus is on it, since the way forward is inside.
    expect(screen.queryByRole("alert")).toBeNull();
    const notice = screen
      .getByText("Your session ended — please log in again. Your note is still here.")
      .closest<HTMLElement>('[role="status"]')!;
    expect(notice).toHaveFocus();
    const link = within(notice).getByRole("link", { name: /Log in from a new tab/ });
    expect(link).toHaveAttribute("target", "_blank");

    // Logged in again over there: the same form sends as it is.
    await userEvent.click(screen.getByRole("button", { name: /Publish curation/ }));
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalled();
  });

  it("does not double-submit: while a write is pending the publish control is busy and a second click is a no-op (AC11)", async () => {
    // A submit that never resolves keeps the modal in the pending state, so we can probe it.
    let resolve: ((o: SubmitOutcome) => void) | undefined;
    const onSubmit = vi.fn<OnSubmit>(
      () => new Promise<SubmitOutcome>((r) => (resolve = r))
    );
    const onClose = vi.fn();
    renderCurate(onSubmit, onClose);
    await userEvent.type(screen.getByRole("textbox"), "Solid note.");
    await userEvent.click(screen.getByRole("checkbox"));

    const publish = screen.getByRole("button", { name: /Publish curation/ });
    await userEvent.click(publish);
    // Pending: the busy label is shown (a text signal, not a spinner alone — §5) and neither a second
    // click nor Enter in a field fires a second write. The control keeps the focus.
    expect(screen.getByRole("button", { name: /Publishing…/ })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    await userEvent.click(publish);
    expect(publish).toHaveFocus();
    screen.getByRole("checkbox").focus();
    await userEvent.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    // Let the in-flight write succeed → the modal closes exactly once.
    resolve?.({ outcome: "added" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe("AddModal — add by link (AC18 / AC19; D1, extended for #64 metadata resolve)", () => {
  // Default: a clean YouTube resolve (state C). Per-test overrides cover D/G.
  beforeEach(() => {
    resolveOEmbed.mockReset();
    resolveOEmbed.mockResolvedValue({
      ok: true,
      meta: {
        title: "Real Knife Sharpening Guide",
        authorName: "Sharp Channel",
        authorUrl: "https://www.youtube.com/@sharpchannel",
        thumbnailUrl: "https://i.ytimg.com/vi/abc123/hqdefault.jpg",
      },
    });
  });

  function renderAdd(onSubmit: ReturnType<typeof makeOk> = makeOk(), onClose = vi.fn()) {
    render(
      <AddModal
        sections={sections}
        topicQid="Q189603"
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );
    return { onSubmit, onClose };
  }

  it("shows an error alert for an unrecognized link, hiding the curate fields (never persists — AC9)", async () => {
    const onSubmit = makeOk();
    renderAdd(onSubmit);
    await userEvent.type(screen.getByRole("textbox"), "https://evil.test/x");
    await userEvent.click(screen.getByRole("button", { name: "Fetch details" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Unrecognized link/);
    expect(screen.queryByRole("combobox", { name: "Stance" })).toBeNull();
    // The metadata resolve must NOT run for an unrecognized link (parse-first — AC9).
    expect(resolveOEmbed).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("resolves real metadata into the preview + reveals curate fields for a recognized YouTube link (AC1/AC3)", async () => {
    renderAdd();
    const input = screen.getByPlaceholderText(/youtu\.be/);
    await userEvent.type(input, "https://youtu.be/abc123");
    await userEvent.click(screen.getByRole("button", { name: "Fetch details" }));
    // Real title + creator land in the preview, with the honest "Resolved via oEmbed" eyebrow (C/AC3).
    expect(
      await screen.findByText("Real Knife Sharpening Guide")
    ).toBeInTheDocument();
    expect(screen.getByText("Sharp Channel")).toBeInTheDocument();
    expect(screen.getByText("Resolved via oEmbed")).toBeInTheDocument();
    // The mock placeholder strings NEVER appear on a resolved clip (AC2).
    expect(screen.queryByText(/mock preview/i)).toBeNull();
    expect(screen.getByRole("combobox", { name: "Stance" })).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", {
        name: "I agree to release my context note under CC BY-SA 4.0.",
      })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add & curate/ })).toBeDisabled();
  });

  it("persists the REAL resolved metadata: onSubmit gets the real caption/creator/thumb, no mock strings (AC1/AC2/AC3)", async () => {
    const onSubmit = makeOk();
    const onClose = vi.fn();
    renderAdd(onSubmit, onClose);
    await userEvent.type(screen.getByPlaceholderText(/youtu\.be/), "https://youtu.be/abc123");
    await userEvent.click(screen.getByRole("button", { name: "Fetch details" }));
    // Wait for the resolved preview, then fill the note + agree.
    await screen.findByText("Real Knife Sharpening Guide");
    const note = screen.getByPlaceholderText(/Separate fact/);
    await userEvent.type(note, "A clip the suggester missed.");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "I agree to release my context note under CC BY-SA 4.0.",
      })
    );
    await userEvent.click(screen.getByRole("button", { name: /Add & curate/ }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const [clip, agreed] = onSubmit.mock.calls[0];
    expect(agreed).toBe(true);
    expect(clip).toMatchObject({
      topicQid: "Q189603",
      platform: "youtube",
      embedUrl: "https://www.youtube-nocookie.com/embed/abc123",
      watchUrl: "https://youtu.be/abc123",
      contextNote: "A clip the suggester missed.",
      // The REAL resolved metadata (AC2), not the mock.
      caption: "Real Knife Sharpening Guide",
      thumbnailUrl: "https://i.ytimg.com/vi/abc123/hqdefault.jpg",
    });
    expect(clip.creator).toMatchObject({
      name: "Sharp Channel",
      handle: "@sharpchannel", // derived like the candidate pipeline (C10).
      url: "https://www.youtube.com/@sharpchannel",
    });
    // The mock strings must NOT appear on a resolved clip (AC2).
    expect(clip.caption).not.toBe("Pasted clip (mock preview)");
    expect(clip.creator.handle).not.toBe("pasted");
    expect(clip.creator.name).not.toBe("Pasted YouTube clip");
    expect(onClose).toHaveBeenCalled();
  });
});
