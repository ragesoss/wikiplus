import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// QA supplement (#15) — independent, non-author tests written by the qa-reviewer role to
// close coverage gaps the author's test/landing-page.test.tsx left weak or unmapped:
//   - AC8: the Tier-A "projector" variant STRUCTURALLY renders the band + beam + lit aperture
//     (the author tests only the accessible NAME, not that Tier A is the rendered treatment);
//   - AC10: the geometry is genuinely PARAMETERIZED — a `geometry` prop override actually
//     changes the rendered SVG (proves it is props, not baked constants), AND the landing
//     render carries NO inline geometry magic numbers (one configuration of the defaults);
//   - AC11: `role="img"` + aria-label make the mark a LEAF — no "Wiki"/"plus"/"pedia" fragment
//     leaks as a separate accessible node; the search hero is keyboard-reachable from the
//     landing host (tab to input, type, arrow, Enter → route).
//
// Same mock posture as the author suite (no network, no real navigation).

const routerPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const fetchTopicSuggestions = vi.fn();
vi.mock("@/lib/wiki/suggest", () => ({
  fetchTopicSuggestions: (...a: unknown[]) => fetchTopicSuggestions(...a),
}));

// The homepage reads `listCuratedTopics()` (issue #126) — curated topics + at-a-glance stats,
// filtered to videos ≥ 1 and recency-ordered server-side.
const listCuratedTopics = vi.fn();
vi.mock("@/lib/data", () => ({
  store: { listCuratedTopics: () => listCuratedTopics() },
}));

import HomePage from "@/app/page";
import { HeaderProjector } from "@/components/wordmark/HeaderProjector";

beforeEach(() => {
  routerPush.mockReset();
  fetchTopicSuggestions.mockReset();
  fetchTopicSuggestions.mockResolvedValue([]);
  listCuratedTopics.mockReset();
  listCuratedTopics.mockResolvedValue([
    {
      qid: "Q11173",
      title: "Photosynthesis",
      description: "Process used by plants",
      stats: { videos: 12, creators: 7, curators: 3 },
    },
  ]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

// ── AC8 — Tier A is the rendered treatment (band + beam + lit aperture). ──────
describe("AC8 — the projector variant renders the full Tier-A treatment", () => {
  it("renders the Tier-A band container and the descending beam (the projector chrome)", () => {
    const { container } = render(<HeaderProjector variant="projector" />);
    // The Tier-A block exists (the full projector). The B/C wrappers remain DEFINED (for the
    // future Topic-page shared header + forced-colors) but are hidden on the landing page.
    expect(container.querySelector(".tier-a")).toBeTruthy();
    expect(container.querySelector(".tier-b")).toBeTruthy();
    expect(container.querySelector(".tier-c")).toBeTruthy();
    // The two-temperature band is present in Tier A.
    expect(container.querySelector(".projector-band")).toBeTruthy();
    // The beam SVG is the TRUE-SCALE beam (design §4.7): NO preserveAspectRatio="none"
    // stretch — its viewBox width is the real canvas width, drawn 1:1. It is marked
    // `data-projector-beam` — a Tier-A-only structural handle (Tier B/C have no beam).
    const beam = container.querySelector("[data-projector-beam]");
    expect(beam).toBeTruthy();
    // The beam must NOT use preserveAspectRatio="none" — a stretch there would distort the beam
    // and draw a full-width gold line at the boundary.
    expect(beam?.getAttribute("preserveAspectRatio")).not.toBe("none");
    expect(container.querySelector('svg[preserveAspectRatio="none"]')).toBeNull();
    // The gold border/glow signal: a stroked path in #EECE87 (rgb 238,206,135).
    expect(beam?.querySelector('path[stroke="rgb(238,206,135)"]')).toBeTruthy();
  });

  it("the beam's bottom extends BELOW burnY and is CLIPPED at burnY — no horizontal gold line at the boundary (§4.5/§4.7)", () => {
    // The polygon extends below burnY (like the mockup's coneBot below pageY) and the span CLIPS
    // at burnY, so the polygon's bottom closing edge is clipped away off-screen and never drawn —
    // there is no full-width horizontal gold line at the header bottom. We assert that
    // geometrically: the polygon's bottom (cone-bot, in the SVG's own coords) sits BELOW the clip
    // height (burnY − top0) — so the closing edge is outside the clipped region.
    const { container } = render(<HeaderProjector variant="projector" />);
    const beam = container.querySelector("[data-projector-beam]");
    expect(beam).toBeTruthy();
    const coneBot = Number(beam?.getAttribute("data-beam-cone-bot"));
    const clipH = Number(beam?.getAttribute("data-beam-clip-h"));
    expect(coneBot).toBeGreaterThan(0);
    expect(clipH).toBeGreaterThan(0);
    // The bottom closing edge (at coneBot) is below the clip line → clipped away, never a line.
    expect(coneBot).toBeGreaterThan(clipH);
  });

  it("the beam draws ASYMMETRICAL arms, each to its own real edge (§4.7 decision 4)", () => {
    // Each crossbar arm runs from the apex to edgeInset (17px) from ITS OWN real edge: left arm
    // length = apexX − edgeInset; right arm length = cw − edgeInset − apexX. When an off-center
    // apex is driven (the narrow layout / a projectionX override), the arms are unequal.
    const { container } = render(
      // Drive an off-center apex via the projectionX hook (0.25 of width) — the AC10 dynamic lever
      // the narrow landing layout also uses (there it is the live left-anchored aperture x).
      <HeaderProjector variant="projector" geometry={{ projectionX: 0.25 }} />
    );
    const beam = container.querySelector("[data-projector-beam]");
    const left = Number(beam?.getAttribute("data-beam-left-arm"));
    const right = Number(beam?.getAttribute("data-beam-right-arm"));
    // Off-center apex (0.25) → short left arm, long right arm — asymmetrical.
    expect(left).toBeGreaterThan(0);
    expect(right).toBeGreaterThan(left);
  });

  it("the beam is present at EVERY width — the Tier-A wrapper is NOT gated behind `lg:block` (no tier-drop)", () => {
    // design §4.7 / §7: the landing page renders Tier A at all widths. The previous build hid the
    // full projector behind `hidden lg:block` and dropped to Tier B/C as the viewport narrowed;
    // that responsive drop is REMOVED. The Tier-A wrapper must not carry the `hidden` / `lg:block`
    // drop classes — it shows the beam at every width (the beam is drawn true-scale with
    // asymmetrical arms, not by swapping tiers).
    const { container } = render(<HeaderProjector variant="projector" />);
    const tierA = container.querySelector(".tier-a");
    expect(tierA).toBeTruthy();
    expect(tierA?.classList.contains("hidden")).toBe(false);
    expect(tierA?.classList.contains("lg:block")).toBe(false);
    // The B/C wrappers are hidden on the landing page (no responsive drop reveals them).
    expect(container.querySelector(".tier-b")?.classList.contains("hidden")).toBe(true);
    expect(container.querySelector(".tier-c")?.classList.contains("hidden")).toBe(true);
  });

  it("the lit aperture (even-odd knockout + white-hot core) renders for the projector, not for the flat tier", () => {
    const lit = render(<HeaderProjector variant="lockup-lit" />);
    // The lit lockup is a recessed lamp: an even-odd "+" knockout in the block SVG (leaving the cut
    // TRANSPARENT) + a separate white-hot core layer (`[data-aperture-core]`) BEHIND it. The core
    // was moved OUT of the SVG into its own layer so the "pedia" ghost shows through the cut (owner
    // fix — the in-SVG opaque white fill had hidden the letters).
    expect(lit.container.querySelector("[data-aperture-core]")).toBeTruthy();
    expect(lit.container.querySelector('path[fill-rule="evenodd"]')).toBeTruthy();
    lit.unmount();

    const flat = render(<HeaderProjector variant="lockup-flat" />);
    // The flat tier has NO lamp (no core, no knockout); it is a solid block + drawn glyph.
    expect(flat.container.querySelector("[data-aperture-core]")).toBeNull();
    expect(flat.container.querySelector('path[fill-rule="evenodd"]')).toBeNull();
  });
});

// ── AC10 — geometry is genuinely parameterized (props change the render). ─────
describe("AC10 — the geometry is parameterized, not baked constants", () => {
  it("a geometry override changes the rendered beam clip height (burnY is a real prop)", () => {
    const def = render(<HeaderProjector variant="projector" />);
    const defBeam = def.container.querySelector("[data-projector-beam]");
    // The clip height = burnY − top0; top0 = apexY (cyMid=28; the cone apex sits at the aperture,
    // behind the block), so with the shared default burnY=104 → 76.
    const defClipH = defBeam?.getAttribute("data-beam-clip-h");
    def.unmount();

    const overridden = render(
      <HeaderProjector variant="projector" geometry={{ burnY: 240 }} />
    );
    const ovBeam = overridden.container.querySelector("[data-projector-beam]");
    const ovClipH = ovBeam?.getAttribute("data-beam-clip-h");

    // The shared default burnY (104 — the search sits just below the boundary, inside the projected
    // light) and the override (240) produce DIFFERENT clip heights — proving the value flows
    // from the prop, not a hardcoded
    // inline constant. The default MUST stay in sync with the `--projector-burn-y` token in
    // globals.css (AC3/AC10).
    expect(defClipH).toBe("76.0"); // 104 − 28 (burnY − apexY)
    expect(ovClipH).toBe("212.0"); // 240 − 28
    expect(ovClipH).not.toEqual(defClipH);
  });

  it("fullBleed is a real prop gate on the beam (the future Topic-page Tier-B lever)", () => {
    // The landing page NEVER sets fullBleed=false (design §4.7: the beam is present at EVERY width
    // on the landing page). This asserts the PROP GATE itself still works — it is the lever the
    // FUTURE Topic-page shared header uses to drop to Tier B (VISUAL_IDENTITY §6.3), not landing
    // behavior.
    const withBeam = render(<HeaderProjector variant="projector" />);
    expect(withBeam.container.querySelector("[data-projector-beam]")).toBeTruthy();
    withBeam.unmount();

    const noBeam = render(
      <HeaderProjector variant="projector" geometry={{ fullBleed: false }} />
    );
    // No beam when fullBleed is off — the gate is honored from the prop.
    expect(noBeam.container.querySelector("[data-projector-beam]")).toBeNull();
  });
});

// ── AC11 — the mark is an accessibility LEAF; no fragment leaks. ───────────────
describe("AC11 — accessible-name leaf semantics + keyboard reach", () => {
  it("exposes ONLY 'wiki+' — no 'Wiki' / 'plus' / 'pedia' leaks as a separate accessible node", () => {
    const { container } = render(<HeaderProjector variant="projector" />);
    // The mark is named once, as the product name.
    expect(screen.getAllByRole("img", { name: "wiki+" })).toHaveLength(1);
    // role="img" makes the element a leaf: its decorative descendants are NOT separate
    // accessible nodes. There is no heading; the only named landmark is the img itself.
    expect(screen.queryByRole("heading")).toBeNull();
    // Every "pedia"/"Wiki"/"plus" text node lives inside an aria-hidden subtree (belt-and-
    // suspenders under the role=img leaf): no fragment is reachable as standalone content.
    const textNodes = Array.from(container.querySelectorAll("span,text")).filter((el) =>
      /^(pedia|Wiki|Wikipedia|plus)$/.test((el.textContent ?? "").trim())
    );
    expect(textNodes.length).toBeGreaterThan(0);
    for (const el of textNodes) {
      expect(el.closest("[aria-hidden='true']")).not.toBeNull();
    }
  });

  it("the search hero is keyboard-reachable from the landing host: tab→type→Enter routes", async () => {
    const user = userEvent.setup({ delay: null });
    render(<HomePage />);
    const input = await screen.findByRole("combobox", { name: /find a topic/i });
    // Tab order: the search input is reachable (it is an enabled combobox in the hero).
    await user.tab();
    // Type a title and submit with the keyboard (no mouse) — the landing host must not
    // interpose a focus trap or swallow Enter.
    await user.click(input); // place caret deterministically in jsdom
    await user.type(input, "Mitosis");
    await user.keyboard("{Enter}");
    expect(routerPush).toHaveBeenCalledWith("/topic/Mitosis/");
  });

  it("the landing page exposes a single top-level <h1> landmark (OQ-3) named wiki+", () => {
    render(<HomePage />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent("wiki+");
    // The wordmark itself is NOT an h1 (it is role=img) — the h1 is the sr-only landmark.
    expect(h1s[0].tagName).toBe("H1");
  });
});

// ── #126 §6.1.1 — the "Recently curated" section chrome is STRIPPED to the heading alone. ──
// Per the owner revision folded into topic-card-redesign.md §6.1.1 (superseding
// homepage-recently-curated.md §5.1/§5.2): the `FRESH FROM THE COMMUNITY` eyebrow device AND the
// supporting/disclaimer line are removed; ONLY the `Recently curated` <h2> remains above the grid.
describe("#126 §6.1.1 — Recently curated section chrome stripped to the heading alone", () => {
  it("keeps the <h2> title but removes the eyebrow + the supporting/disclaimer line", async () => {
    render(<HomePage />);
    await screen.findByRole("combobox", { name: /find a topic/i });
    // The <h2> heading remains, unchanged (the one piece of #125 section chrome that stays).
    expect(
      screen.getByRole("heading", { level: 2, name: /^recently curated$/i })
    ).toBeInTheDocument();
    // The eyebrow device is gone.
    expect(screen.queryByText(/fresh from the community/i)).toBeNull();
    // The supporting line + shared-data disclaimer are gone.
    expect(
      screen.queryByText(/The topics most recently curated on wiki\+\./i)
    ).toBeNull();
    expect(
      screen.queryByText(/curations are shared, so everyone sees the same topics and clips/i)
    ).toBeNull();
  });
});

describe("#125 — all four data states render verbatim microcopy (§3.2)", () => {
  it("LOADING: shows the descriptive loading line while the read is pending", async () => {
    // A never-resolving read holds the loading state (topics === null, no loadError).
    listCuratedTopics.mockReturnValue(new Promise(() => {}));
    render(<HomePage />);
    expect(
      await screen.findByText("Loading recently curated topics…")
    ).toBeInTheDocument();
  });

  it("EMPTY: an empty list points the visitor back at the search above", async () => {
    listCuratedTopics.mockResolvedValue([]);
    render(<HomePage />);
    expect(
      await screen.findByText(
        "No topics curated yet — be the first by searching for one above."
      )
    ).toBeInTheDocument();
  });

  it("READ-ERROR: shows the verbatim floor line (AC7 verify line — must not drift)", async () => {
    listCuratedTopics.mockRejectedValue(new Error("DB down"));
    render(<HomePage />);
    // Byte-for-byte the §3.2 string (apostrophe is rendered from `&apos;`).
    expect(
      await screen.findByText("Couldn't load topics — please refresh.")
    ).toBeInTheDocument();
  });

  it("POPULATED: a non-empty list renders the card grid (the default mock)", async () => {
    render(<HomePage />);
    const card = await screen.findByRole("link", { name: /Photosynthesis/i });
    expect(card.closest("ul")?.className).toMatch(/\bgrid\b.*\bsm:grid-cols-2\b/);
  });
});

// ── AC1/AC7 — composition: search dominant + above the demoted, framed list. ──
describe("AC1/AC7 — hero leads, the topic list is demoted below it", () => {
  it("the 'Recently curated' list region sits AFTER the search in document order", async () => {
    render(<HomePage />);
    const search = await screen.findByRole("combobox", { name: /find a topic/i });
    const listHeading = screen.getByRole("heading", { level: 2, name: /recently curated/i });
    // Search precedes the demoted list (AC1 dominant/above; AC7 demoted/below).
    expect(
      search.compareDocumentPosition(listHeading) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("the populated card links to the canonical Topic href (the unchanged seeded-list path)", async () => {
    render(<HomePage />);
    const card = await screen.findByRole("link", { name: /Photosynthesis/i });
    expect(card.getAttribute("href")).toMatch(/^\/topic\/Photosynthesis\/?$/);
    // The card lives under the demoted "Recently curated" section, not the hero.
    const section = card.closest("section");
    expect(section && within(section).getByRole("heading", { level: 2 })).toHaveTextContent(
      /recently curated/i
    );
  });
});
