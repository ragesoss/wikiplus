"use client";

// HeaderProjector — the "Daylight Projector" wordmark (#15), the first implementation of
// the LOCKED identity in docs/VISUAL_IDENTITY.md (variant 01, Tier A). One reusable,
// tier-aware, PARAMETERIZED component (AC9/AC10). Bespoke Tailwind + inline SVG — no
// shadcn, no new font (serif "Wiki"/"pedia" reuse the article Georgia stack; "plus" reuses
// the Source Sans Pro stack via `.plus-disp`).
//
// Design contract: docs/design/landing-page.md §4 (Tier-A geometry mapped to the hero),
// §5 (this API: §5.1 tiers, §5.2 geometry props/tokens, §5.3 tokens), §7 (responsive),
// §8 (a11y). Geometry source of truth:
// mockups/wordmark-projector-illuminate.html buildScene() (variant 01).
//
// Key layout properties (design §4.3/§4.7/§7):
//   1. TIGHT SEAM. The lockup is laid out as a shrink-to-fit inline-flex row: "Wiki" takes its
//      INTRINSIC width (no fixed WIKI_W) and the zine block butts immediately against "Wiki"'s
//      right edge (no gap). The ghost "Wikipedia"/"pedia" is covered by the block from the seam
//      rightward and is glimpsed ONLY through the lit "+" aperture — never floating in a gap.
//   2. TIGHT COMPOSITION. burnY and cyMid sit close together (short cone, crossbar near burnY) so
//      the mark reads as a projection landing ON the search, not a far-off underline.
//   3. BEAM AT EVERY WIDTH (fluid). The landing page renders Tier A "projector" at ALL widths —
//      no tier-drop. The beam is drawn TRUE-SCALE: a full-width SVG whose viewBox width = the real
//      canvas width in px (no preserveAspectRatio stretch), so the stem width and flare angle are
//      identical at every viewport while the brackets always reach both real page edges (design
//      §4.7). The Tier B/C/D variants remain DEFINED for the future Topic-page shared header, but
//      the landing call (variant="projector") shows the full projector at every viewport.
//
// SCOPE (AC10): the geometry below is exposed as named props/typed config with the Tier-A
// landing defaults pinned as CSS variables (`--projector-*`, app/globals.css `.header-projector`).
// The landing render is ONE configuration — `<HeaderProjector variant="projector" />` with NO
// inline geometry numbers at the call site. The DYNAMIC behavior (live column-ratio measurement,
// runtime re-projection) is NOT implemented — only the API shape.

import Link from "next/link";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { computeWordmarkAnchor, DEFAULT_NARROW_BELOW } from "@/lib/header/anchor";

// ── The four tiers (design §5.1 / VISUAL_IDENTITY §6.2). ──────────────────────
export type HeaderProjectorVariant =
  | "projector" // Tier A — full treatment; the LANDING page uses this at EVERY width
  | "lockup-lit" // Tier B — lockup + lit aperture, no beam (future Topic-page fallback)
  | "lockup-flat" // Tier C — plain lockup, flat "+" block (future Topic-page + forced-colors)
  | "glyph"; // Tier D — the "+" zine tile alone (favicon/app-icon scale)

// ── Parameterized geometry (design §5.2 / AC10). Optional per-prop overrides; any value
// left undefined falls back to the pinned `--projector-*` token default. The landing page
// passes NONE of these — it is one configuration of the defaults. ─────────────
export interface ProjectorGeometry {
  /** beamSlope — beam arm half-width = (y − apex)·tan. Token: --projector-beam-tan (0.6). */
  beamSlope?: number;
  /** beamCrossUp(px) — how far above burnY the crossbar sits. Token: --projector-cross-up (28). */
  beamCrossUp?: number;
  /** beamEdgeInset(px) — crossbar end inset before brackets go off-page. Token: --projector-edge-inset (17). */
  beamEdgeInset?: number;
  /** burnY(px) — band height / content boundary where the beam burns to the host background.
   * Token: --projector-burn-y (104 — the shared Tier-A default both hosts render). */
  burnY?: number;
  /** projectionX — beam apex x as a fraction (0..1) of width. The reserved AC10 dynamic hook the
   * future Topic-page header drives. On the landing page it is OMITTED — the apex x is the LIVE
   * aperture x (centered on desktop / left-anchored at narrow widths — §4.3), computed from the
   * layout, not a static fraction. */
  projectionX?: number;
  /** seamRatio — wiki/plus seam position driven by a column ratio. Token: --projector-seam-ratio (0.5 centered). */
  seamRatio?: number;
  /** fullBleed — gold border runs off real page edges (Tier A requires true). Default true. */
  fullBleed?: boolean;
  /** cyMid(px) — wordmark row centre from the band top. Token default 28 (the shared Tier-A
   * default both hosts render = SLIM_BAR_HEIGHT/2). */
  cyMid?: number;
  /** leftInset(px) — the SELF-CONTAINED (narrow / < lg, no `projectionX`) left edge of the lockup,
   * i.e. where "Wiki" begins. Token default LANDING_PAD_X (16px — the landing hero's px-4 inset).
   * The #72 Topic host passes a LARGER inset so the self-contained lockup clears the upper-left
   * search slot (DEFECT-A fix: the lit lockup never overlaps the search at < lg). It has NO effect
   * when `projectionX` is set (≥ lg seam-on-divider) — there the apex is the driven divider x. */
  leftInset?: number;
  /** narrowBelow(px) — the width below which the lockup is self-contained / LEFT-anchored (and at/
   * above which it is centered at cw/2). Token default `md` (768) — the landing hero / Home. The #144
   * scroll-aware Topic host passes `lg` (1024) so the self-contained left-anchored regime covers the
   * WHOLE `< lg` band (the md–lg chrome row is packed — search · wordmark · cue · auth — so centering
   * the lockup there overlapped the search/cue; left-anchoring past the inline search clears them).
   * Home keeps the 768 default (AC4 guardrail). No effect when `projectionX` is set (≥ lg). */
  narrowBelow?: number;
}

export interface HeaderProjectorProps {
  /** Tier (design §5.1). Default "lockup-flat" — the safest, smallest treatment. */
  variant?: HeaderProjectorVariant;
  /** The mark's accessible name (design §8.1). Default "wiki+". */
  accessibleName?: string;
  /** Render as a link (e.g. home) or a plain div. Default "div". Every form of the mark links with the
   * router's `Link`, so going home doesn't load the app again. */
  as?: "div" | "a";
  /** href when `as="a"`. */
  href?: string;
  /** Per-instance geometry overrides (AC10). Omit on the landing page — defaults are the config. */
  geometry?: ProjectorGeometry;
  /** #72/#96 DEFECT-B: the scroll-aware transition, OWNED by the Tier-A "projector" variant so both
   * the lit lockup+beam and the flat slim lockup share ONE lockup origin (the live `apexX`) — only
   * opacity animates, never position, so there is NO two-wordmark ghost mid-transition. When
   * `continuous` is set the FLAT lockup stays fully opaque at that origin (the stable card + home
   * link) and the lit aperture GLOW + beam fade out ON TOP of it as `p` rises — so the card never
   * washes out and always occludes the beam apex. Driven CONTINUOUSLY by the `p`-derived CSS vars
   * the host writes (`--beam-opacity` + the live burn boundary `--topic-burn-y`, #96 §3.2/§4.2). The
   * flat lockup is the interactive home link (the lit layer is decorative). Undefined (the landing
   * page) ⇒ no slim layer, beam always shown — the landing header is unchanged (AC12). */
  continuous?: boolean;
  /** Suppress the projector wordmark layer ENTIRELY (docs/design/topic-mobile-search.md §3.2). The
   * Topic host sets this while the narrow (< md) search disclosure is OPEN: the projector renders
   * NOTHING — no lit lockup, no beam, and no projector-layer glyph — so neither a gold beam nor a
   * stray mark ever sits BEHIND the open field (AC4). The "+" wordmark for that state is instead
   * hosted as a chrome-row flex child in the MIDDLE (between the field and the login), the existing
   * `GlyphTile` mark inside a home link (no fork — AC1). On close this clears and the
   * normal `p`-driven lockup/beam returns. Only meaningful on the scroll-aware host. Undefined
   * elsewhere. */
  suppressWordmark?: boolean;
  className?: string;
}

// ── Fixed lockup-scale constants (VISUAL_IDENTITY §4.1/§4.3, from buildScene). These size
// the lockup itself (identity-fixed — the block does NOT scale with the header, §4.2). They
// are intrinsic to the mark, not layout geometry, so they live here, not as call-site
// numbers. ────────────────────────────────────────────────────────────────────
const FS = 42; // "Wiki"/"pedia"/ghost Georgia size
const BH = 56; // zine block height
const ARM_A = 8; // "+" arm half-thickness
const ARM_B = Math.min(BH * 0.32, 18); // "+" arm reach
const CORE = 44; // white-hot aperture core box
const PEDIA_OPACITY = 0.24; // halation ghost (VISUAL_IDENTITY §2.8 / o.pedia)
const CUT_CX = 27; // aperture x within the block (mockup cutCx clamp → ~27 at this scale)

// ── Seam → aperture offset (#72 §3.3). The lockup is positioned so its APERTURE lands on the
// live apex x; the SEAM (where "Wiki" ends and the indigo block begins) sits this many px to the
// LEFT of the aperture: the block's 2px left margin + the cut inset within the block. So a Topic
// host that wants the SEAM on the gutter centre drives the apex (projectionX) to
// gutter_centre + APERTURE_SEAM_OFFSET. Exported so the seam-on-divider math lives in ONE place.
export const APERTURE_SEAM_OFFSET = 2 + CUT_CX; // ≈ 29px

// SSR-safe tight estimate of the "Wiki" serif advance (Georgia 600 42px). The mockup measures
// `crisp.offsetWidth` (~95px); we use that REAL advance. It is only the no-JS fallback for the
// beam apex x; the tight seam itself comes from the shrink-to-fit inline-flex layout (no fixed
// width on "Wiki"), so this constant never opens a gap. The live aperture x is measured once and
// exposed as a CSS var.
const WIKI_W_EST = 95;
// SSR fallback for the aperture center's x within the full lockup, from the lockup's left edge:
// "Wiki" advance + the block's 2px margin + the cut inset. Used to land the aperture (not the
// lockup midpoint) on the beam apex (§4.3) before the measure resolves.
const APERTURE_X_EST = WIKI_W_EST + 2 + CUT_CX;

// SSR fallbacks for the true-scale beam (design §4.7). The beam viewBox width = the REAL band width
// `cw`; before the client measures it we draw at a sensible desktop fallback so SSR renders a
// coherent (centered) beam without JS. The desktop(centered) ↔ narrow(left-anchored) switch is the
// `narrowBelow` geometry input (DEFAULT_NARROW_BELOW = Tailwind `md` 768 for Home; the #144 Topic
// host passes `lg` 1024) — resolved by `computeWordmarkAnchor` (lib/header/anchor.ts). LANDING_PAD_X
// is the narrow-layout left inset of the lockup (matches the hero column's px-4), so the
// left-anchored aperture x = LANDING_PAD_X + apertureX.
const CW_FALLBACK = 960;
const LANDING_PAD_X = 16;
// #72 DEFECT-A — the "squeeze" width (design §5.5/§5.6, DQ-2): below this the full lockup +
// upper-left search + auth cannot coexist on one slim row, so the SCROLL-AWARE Topic host
// collapses the wordmark to the Tier-D `glyph` tile (the "+" block alone) so the search has room.
// The landing host never squeezes (no search slot — its lockup scales via .projector-lockup-fit).
export const SQUEEZE_BREAKPOINT = 380;

// 12-point "+" polygon (mockup plusPath). Used for the aperture knockout, the gold rim,
// and the screen-blend bleed.
function plusPath(cx: number, cy: number, a: number, b: number): string {
  const P: [number, number][] = [
    [cx - a, cy - b], [cx + a, cy - b], [cx + a, cy - a], [cx + b, cy - a],
    [cx + b, cy + a], [cx + a, cy + a], [cx + a, cy + b], [cx - a, cy + b],
    [cx - a, cy + a], [cx - b, cy + a], [cx - b, cy - a], [cx - a, cy - a],
  ];
  return "M" + P.map((p) => p.join(" ")).join(" L") + " Z";
}

// Mix an [r,g,b] toward white by t (0..1) — the aperture core's warm-at-rim radial.
function mix(c: [number, number, number], t: number): string {
  return c.map((v) => Math.round(v + (255 - v) * t)).join(",");
}

const GOLD_FILL: [number, number, number] = [255, 236, 178]; // #FFECB2 (mixed toward white)
const GOLD_RIM_RGB = "238,206,135"; // #EECE87 — the single signal-carrying edge gold
// The beam's edge-glow as [strokeWidth, opacity] layers, drawn widest first (filter-free halo).
const GLOW_STROKES: [number, number][] = [
  [22, 0.07],
  [14, 0.1],
  [8, 0.18],
  [4, 0.3],
];

// ── The indigo "+" zine block (VISUAL_IDENTITY §5.3): even-odd knockout, 2px ink border,
// hard offset shadow arms, white "plus", with the lit aperture (core + gold rim + bleed) for
// Tiers A/B, or a flat drawn "+" for Tier C/D. Rendered as a fixed-size inline SVG so it never
// stretches. ──────────────────────────────────────────────────────────────────
function ZineBlock({ lit, uid }: { lit: boolean; uid: string }) {
  // Block width: room for the cut + "plus" text (mockup bw formula, fixed scale).
  const cutCx = CUT_CX; // aperture x within the block
  const bw = cutCx + ARM_B + 13 + 64;
  const cy = BH / 2;
  const plus = plusPath(cutCx, cy, ARM_A, ARM_B);

  return (
    <svg
      width={bw}
      height={BH}
      viewBox={`0 0 ${bw} ${BH}`}
      aria-hidden="true"
      style={{ display: "block", overflow: "visible" }}
    >
      <defs>
        <clipPath id={`cp-${uid}`}>
          <path d={plus} />
        </clipPath>
        <filter id={`fb-${uid}`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="0.85" />
        </filter>
      </defs>
      {/* Hard offset shadow arms (the .plus-card hard offset drop shadow). */}
      <rect x={6} y={BH} width={bw} height={6} fill="var(--color-hardbox-offset)" />
      <rect x={bw} y={6} width={6} height={BH} fill="var(--color-hardbox-offset)" />
      {lit ? (
        <>
          {/* Even-odd knockout: indigo block with the "+" cut OUT. The cut is left TRANSPARENT —
              the white-hot core + the faint "pedia" ghost are SEPARATE layers BEHIND this SVG (in
              Lockup) and show THROUGH the cut, exactly as the mockup stacks them (white backing →
              black "pedia" → block-with-transparent-cut). The earlier build filled the cut with an
              opaque white rect+core circle HERE, inside the SVG, which painted over the pedia ghost
              behind it — so no hint of the letters survived (owner). Now nothing opaque fills the
              cut; only the gold rim is drawn on its edge. */}
          <path
            d={`M0 0 H${bw} V${BH} H0 Z ${plus}`}
            fill="#676EB4"
            fillRule="evenodd"
          />
          {/* Gold rim: stroke ON the "+" path, clipped to the interior + blurred — gold at the
              edge, fading inward over the transparent cut so the lit core + pedia behind show
              through (NOT a circular glow). */}
          <path
            d={plus}
            fill="none"
            stroke={`rgb(${GOLD_RIM_RGB})`}
            strokeWidth={3}
            strokeOpacity={0.85}
            clipPath={`url(#cp-${uid})`}
            filter={`url(#fb-${uid})`}
          />
        </>
      ) : (
        <>
          {/* Tier C/D flat block: solid indigo with a DRAWN white "+" glyph (no lamp). */}
          <rect x={0} y={0} width={bw} height={BH} fill="#676EB4" />
          <path d={plus} fill="#ffffff" />
        </>
      )}
      {/* 2px ink border (matches .plus-card exactly). */}
      <rect x={1} y={1} width={bw - 2} height={BH - 2} fill="none" stroke="var(--color-hardbox)" strokeWidth={2} />
      <text
        x={cutCx + ARM_B + 13}
        y={cy + 1}
        dominantBaseline="middle"
        className="plus-disp"
        fontWeight={900}
        fontSize={Math.round(BH * 0.46)}
        letterSpacing={-1}
        fill="#fff"
      >
        plus
      </text>
    </svg>
  );
}

// ── The "+"-shaped screen-blend bleed (VISUAL_IDENTITY §5.5): two blurred "+" shapes drawn
// OVER the block, screen-blended, so the bleed traces the "+" outline onto the indigo (a
// near no-op over the white cut interior). Positioned over the aperture center. ──
function ApertureBleed() {
  const gw = 100;
  const a = ARM_A;
  const b = ARM_B;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute"
      style={{
        left: -gw / 2,
        top: -gw / 2,
        width: gw,
        height: gw,
        mixBlendMode: "screen",
        filter: "blur(4px)",
      }}
    >
      <svg width={gw} height={gw} viewBox={`0 0 ${gw} ${gw}`} style={{ display: "block" }} aria-hidden="true">
        <path d={plusPath(gw / 2, gw / 2, a + 4, b + 4)} fill={`rgb(${GOLD_RIM_RGB})`} opacity={0.46} />
        <path d={plusPath(gw / 2, gw / 2, a + 1, b + 1)} fill="rgb(255,252,246)" opacity={0.92} />
      </svg>
    </span>
  );
}

// ── The geometric "+" beam (VISUAL_IDENTITY §5.6 / design §4.7). ──────────────────
//
// TRUE-SCALE, ASYMMETRICAL-ARM model (design §4.7):
//   • The SVG is full-width but its viewBox width = the REAL canvas width `cw` in pixels, with NO
//     `preserveAspectRatio="none"` override — so the coordinate system is 1:1 px (option (b) of
//     §4.7, exactly what the mockup's buildScene() does: viewBox="0 0 {cw} {svgH}", no PAR). The
//     central stem width = the "+" cutout width and the flare angle (`beamSlope` = 0.6) are drawn
//     at TRUE pixel scale — identical at 320px and 1920px. `cw` enters as a real length, never as
//     a stretch ratio. NOTHING is horizontally stretched.
//   • The apex x = the LIVE aperture x (`apexX`, px) — centered on desktop, left at narrow. The
//     two crossbar arms are ASYMMETRICAL: the left arm runs apex→`edgeInset` (length apexX −
//     edgeInset), the right arm runs apex→`cw − edgeInset` (length cw − edgeInset − apexX). Arm
//     length is the ONLY horizontal thing that varies with layout/width.
//   • NO BOUNDARY UNDERLINE: the polygon's bottom vertices sit at `coneBot`, which is BELOW `burnY`
//     (like the mockup's `coneBot` below `pageY`). The whole span is then CLIPPED at `burnY`
//     (`height: burnY; overflow: hidden`), so the polygon's bottom CLOSING EDGE (the horizontal
//     segment joining the two bottom vertices) lies below the clip line and is NEVER drawn as a
//     stroke at the boundary. At/near `burnY` only the two diagonal brackets exiting the left/right
//     viewport edges (the `dn` down-and-out turns) and the crossbar arms ABOVE the boundary are
//     visible — there is NO full-width horizontal gold line at the header bottom.
//   • The 2px gold stroke is `non-scaling-stroke` so it stays a true 2px (the viewBox is 1:1 here,
//     so this is belt-and-suspenders, but it keeps the stroke crisp under any DPR rounding).
//
// `cw` is the live canvas width (measured client-side; SSR fallback `CW_FALLBACK`). fullBleed=false
// ⇒ no beam (the future Tier-B threshold; never used on the landing page).
function Beam({
  cw,
  burnY,
  apexY,
  beamSlope,
  crossUp,
  edgeInset,
  apexX,
}: {
  cw: number; // live canvas width in real px (true-scale viewBox width — NO stretch)
  burnY: number;
  apexY: number; // beam apex y = aperture center y
  beamSlope: number;
  crossUp: number;
  edgeInset: number;
  apexX: number; // beam apex x in real px = the LIVE aperture x (centered desktop / left narrow)
}) {
  // The cone's apex is a POINT at the aperture center (apexY), which sits BEHIND the zine block
  // (the block, drawn after the beam, occludes the apex region). So the beam has NO horizontal
  // gold cap at the top (the apex is a zero-width point, not a flat top edge) and NO gap — it
  // emerges flush from under the block's bottom (black zine) edge, exactly touching it: no top
  // gold border on the apex; the beam touches the black zine edge.
  const top0 = apexY;
  const crossY = burnY - crossUp; // crossbar sits crossUp above the burn boundary
  // The polygon extends BELOW burnY to coneBot, then the span clips at burnY (so the bottom
  // closing edge lies below the clip line and no line is drawn at the boundary). Mirrors the
  // mockup's coneBot below pageY;
  // svgH spans top0→coneBot. The exact coneBot only needs to be safely below burnY so the bottom
  // edge clips away; the brackets reach the edges well before it. Use the mockup's relationship.
  const coneBot = burnY + 96; // comfortably below burnY (mockup: ~96px below pageY=150 → 246)
  const svgH = coneBot - top0;
  const LX = edgeInset;
  const RX = cw - edgeInset;
  const hw = (y: number) => (y - apexY) * beamSlope; // cone half-width at height y (true-scale)
  const dn = (coneBot - crossY) * beamSlope; // bracket down-and-out expansion past the crossbar
  // y mapped into the SVG's own coordinate space (origin at top0).
  const yy = (y: number) => y - top0;
  // 8-point polygon (mockup P): narrow true-scale cone → horizontal crossbar arms reaching
  // edgeInset from EACH real edge (asymmetrical when apexX is off-center) → brackets return to
  // the beam angle and expand down-and-out PAST the edges to coneBot (below burnY → clipped).
  const P: [number, number][] = [
    [apexX - hw(top0), top0],
    [apexX + hw(top0), top0],
    [apexX + hw(crossY), crossY],
    [RX, crossY],
    [RX + dn, coneBot],
    [LX - dn, coneBot],
    [LX, crossY],
    [apexX - hw(crossY), crossY],
  ];
  const d =
    "M" + P.map((p) => `${p[0].toFixed(1)},${yy(p[1]).toFixed(1)}`).join(" L") + " Z";
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0"
      style={{
        top: top0, // SVG starts at the beam top; the span clips its bottom at burnY
        height: burnY - top0,
        // overflow:hidden clips the SVG CONTENT at burnY (the polygon's bottom closing edge sits
        // below this and is never drawn), glow strokes included. Draw the glow with plain strokes,
        // never a blur filter (CSS `filter` or SVG <filter>): Chromium's GPU raster paints a
        // filtered full-width cone here with a ghost copy of it offset sideways.
        overflow: "hidden",
      }}
    >
      <svg
        width={cw}
        height={svgH}
        viewBox={`0 0 ${cw} ${svgH}`}
        style={{ display: "block", overflow: "visible" }}
        aria-hidden="true"
        data-projector-beam=""
        // The beam's structural markers for verification (no PAR override = true-scale):
        // data-beam-cone-bot = the polygon's bottom y (BELOW burnY, in the SVG's own coords);
        // data-beam-clip-h   = the clip height (burnY − top0). cone-bot > clip-h proves the bottom
        // closing edge sits BELOW the clip line and is clipped away → NO horizontal line at burnY.
        data-beam-cone-bot={(coneBot - top0).toFixed(1)}
        data-beam-clip-h={(burnY - top0).toFixed(1)}
        data-beam-apex-x={apexX.toFixed(1)}
        data-beam-left-arm={(apexX - edgeInset).toFixed(1)}
        data-beam-right-arm={(cw - edgeInset - apexX).toFixed(1)}
      >
        {/* viewBox width = cw (1:1 px) — the stem + angle are TRUE-SCALE, never stretched.
            non-scaling-stroke keeps the 2px gold edge crisp. The interior is bright white light
            (--projector-burn-bg: #FFFFFF on BOTH hosts — spec Decision 2 / AC6); the gold stroke
            stays the signal-carrying edge. On Topic the white beam lands on the white page top (the
            page's .topic-illum falloff carries the grey, not the beam) so the edge meets no seam. */}
        {/* The gold edge-glow: stacked translucent gold strokes BEHIND the beam path, widest and
            faintest first, approximating a soft 4px + 11px halo. The beam's own fill (drawn after)
            covers their inner halves, so the glow shows only outside the edge — like a drop-shadow. */}
        {GLOW_STROKES.map(([w, o]) => (
          <path
            key={w}
            d={d}
            fill="none"
            stroke={`rgb(${GOLD_RIM_RGB})`}
            strokeOpacity={o}
            strokeWidth={w}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path
          d={d}
          fill="var(--projector-burn-bg)"
          stroke={`rgb(${GOLD_RIM_RGB})`}
          strokeWidth={2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}

// ── The lockup unit: ghost "Wikipedia" + crisp "Wiki" + "pedia" halation + the zine block.
// Laid out as a SHRINK-TO-FIT inline-flex row: "Wiki" is an UNSIZED
// inline span (intrinsic width) and the block follows with no left padding, so the seam is
// tight at every width and NO magic width is load-bearing for the gap.
//
// `wikiRef` (optional) lets the parent measure "Wiki"'s real advance ONCE (a useLayoutEffect)
// to land the beam apex on the aperture; the seam tightness does not depend on that measure.
function Lockup({
  lit,
  uid,
  wikiRef,
}: {
  lit: boolean;
  uid: string;
  wikiRef?: React.Ref<HTMLSpanElement>;
}) {
  return (
    <span className="relative inline-flex items-center" style={{ height: BH, lineHeight: 1 }}>
      {/* Ghost full "Wikipedia" (Wikipedia persists) — left-anchored under crisp "Wiki", so it
          sits BEHIND the block from the seam rightward (covered; glimpsed only through the cut). */}
      <span
        aria-hidden="true"
        className="projector-serif pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 whitespace-nowrap"
        style={{ fontWeight: 600, fontSize: FS, color: "#6a5e46", opacity: 0.06, filter: "blur(0.8px)" }}
      >
        Wikipedia
      </span>
      {/* Crisp "Wiki" (the source serif). REAL text — meets AA (~17:1 on the header field).
          NO fixed width: it takes its intrinsic advance so the block butts tight at the seam. */}
      <span
        ref={wikiRef}
        aria-hidden="true"
        className="projector-serif relative whitespace-nowrap"
        // The serif "Wiki" ink is the faithful Wikipedia black on the light skin; a skin re-points it
        // via --wordmark-wiki-ink (zine-dark → a light ink on the dark band, spec §6.1). The literal
        // fallback keeps the light render byte-identical when no skin is set.
        style={{ fontWeight: 600, fontSize: FS, color: "var(--wordmark-wiki-ink, #1b1b1b)" }}
      >
        Wiki
      </span>
      {/* The zine block + the lit-aperture stack, butting the seam (only the block's own 2px ink
          border as margin — NOT a gap; the mockup's bx = seam). When lit, the aperture is a RECESSED
          LAMP built as LAYERS, in the SAME z-order as the mockup's buildScene
          (wordmark-projector-illuminate.html): white-hot core (behind) → faint "pedia" ghost OVER
          the core → the zine block whose "+" cut is a TRANSPARENT knockout (so the core+pedia show
          THROUGH it) → the screen-blend bleed on top. Reproducing that stack here (rather than
          filling the cut with opaque white inside the SVG) is what restores the faint hint of the
          "pedia" letters in the aperture (owner: the build had lost it entirely).
          aria-hidden: the whole zine-block subtree is decorative (the mark is named once on the
          Container via role=img/aria-label); hiding it keeps the "plus"/"pedia" text out of the
          accessibility tree regardless of which layers render per tier. */}
      <span aria-hidden="true" className="relative inline-flex items-center" style={{ marginLeft: 2 }}>
        {lit && (
          <>
            {/* White-hot core (mockup z=2): a 44×44 radial that is pure white across its middle and
                warms to gold only at the very rim. Centered on the cut, BEHIND everything, so only
                the part inside the transparent "+" shows. NOT clipped to the "+" here — the block's
                cut does the masking, exactly as the mockup's free-standing radial div does. */}
            <span
              aria-hidden="true"
              data-aperture-core=""
              className="pointer-events-none absolute top-1/2"
              style={{
                left: CUT_CX - CORE / 2,
                width: CORE,
                height: CORE,
                transform: "translateY(-50%)",
                zIndex: 0,
                background: `radial-gradient(circle at 50% 46%, #fff 0%, #fff 74%, rgb(${mix(GOLD_FILL, 0.5)}) 93%, rgb(${mix(GOLD_FILL, 0.22)}) 100%)`,
              }}
            />
            {/* "pedia" halation ghost (mockup z=5): pure-black letters at low opacity, blurred,
                printed OVER the white core but BEHIND the block. The core light reads as washing
                over them, so they're the faintest dark ghosts — glimpsed ONLY through the lit "+"
                aperture (the block's indigo covers them everywhere else). */}
            <span
              aria-hidden="true"
              className="projector-serif pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 whitespace-nowrap"
              style={{ fontWeight: 600, fontSize: FS, color: "#000", opacity: PEDIA_OPACITY, filter: "blur(1.45px)", zIndex: 1 }}
            >
              pedia
            </span>
          </>
        )}
        {/* The zine block, ABOVE the core+pedia (mockup z=9). When lit, its "+" cut is transparent
            and reveals the lit core + pedia behind; when flat, it is a solid block with a drawn "+".
            aria-hidden: this wrapper carries the SVG's "plus" text content, so it must stay inside
            the mark's hidden subtree (the accessible name is the container's "wiki+" alone). */}
        <span aria-hidden="true" className="relative" style={{ zIndex: 2 }}>
          <ZineBlock lit={lit} uid={uid} />
        </span>
        {/* The screen-blend "+"-outline bleed, over the aperture center (mockup z=12, on top). */}
        {lit && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2"
            style={{ left: CUT_CX, zIndex: 3 }}
          >
            <ApertureBleed />
          </span>
        )}
      </span>
    </span>
  );
}

export function HeaderProjector({
  variant = "lockup-flat",
  accessibleName = "wiki+",
  as = "div",
  href,
  geometry,
  continuous,
  suppressWordmark,
  className = "",
}: HeaderProjectorProps) {
  // Stable id for SVG defs (avoids collisions if two instances ever render). Derived from the
  // accessible name + variant — deterministic, so SSR and client markup match.
  const uid = `${variant}-${accessibleName}`.replace(/[^a-zA-Z0-9]/g, "");
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");

  // Resolve geometry: explicit prop > pinned token default. For the SSR-rendered SVG paths we
  // need concrete numbers, so the JS defaults MIRROR the pinned `--projector-*` tokens in
  // globals.css — kept in sync intentionally (AC3/AC10). burnY default = 104 (the SHARED Tier-A
  // band height both hosts render — Home passes no override; Topic's TOPIC_GEOMETRY equals it).
  const burnY = geometry?.burnY ?? 104;
  const beamSlope = geometry?.beamSlope ?? 0.6;
  const crossUp = geometry?.beamCrossUp ?? 28;
  const edgeInset = geometry?.beamEdgeInset ?? 17;
  const seamRatio = geometry?.seamRatio ?? 0.5; // reserved (future column-ratio); centered now
  const fullBleed = geometry?.fullBleed ?? true;
  // projectionX is the reserved AC10 hook (0..1 of width) the FUTURE Topic-page header drives;
  // on the landing page the apex x is the LIVE aperture x, computed from the layout below. When
  // a caller passes projectionX explicitly we honor it as a fraction (the dynamic-API shape).
  const projectionXFrac = geometry?.projectionX; // undefined on the landing page (layout-driven)
  void seamRatio; // API-shape only (AC10) — no dynamic re-seam; documented, unused.

  // Wordmark row center from the header top. The SHARED default is 28 (with burnY 104): the
  // wordmark row centres on the 56px chrome-row centre (SLIM_BAR_HEIGHT/2), so the lit lockup
  // aligns with the search + auth cards and the flat 56px lockup fills the slim bar exactly
  // (spec Decision 1 / §2.3). Both hosts use this default — Home passes no override; the Topic
  // host's TOPIC_GEOMETRY passes the same 28 (a no-op equal to the default). The cone length is
  // burnY − cyMid (= 76); nothing else about the beam changes.
  const cyMid = geometry?.cyMid ?? 28;

  // ── Live geometry measurement (design §4.3 / §4.7). The beam is drawn TRUE-SCALE
  // at the real canvas width `cw`, with the apex on the LIVE aperture x — so we measure both on
  // the client (resize-tracked). The apex x is LAYOUT-DRIVEN, not center-locked:
  //   • desktop (≥ md, ~≥ 768px): the lockup is CENTERED → aperture (= apex) at cw/2.
  //   • narrow  (< md):           the lockup is LEFT-anchored → aperture (= apex) at
  //                               LANDING_PAD_X + apertureX.
  // The aperture x WITHIN the lockup is "Wiki"'s real advance + the block's 2px margin + the cut
  // inset; we measure "Wiki"'s advance once it's laid out (the seam tightness itself needs no
  // measure — it comes from the shrink-to-fit Lockup). SSR/first paint uses the tight WIKI_W_EST
  // (~95px) + a sensible cw fallback so it is correct without JS; the measure refines it.
  const wikiRef = useRef<HTMLSpanElement>(null);
  const [apertureX, setApertureX] = useState<number>(APERTURE_X_EST);
  const [cw, setCw] = useState<number>(CW_FALLBACK);
  // FIRST PAINT (docs/design/ux-joy-pass.md §4.1): the server can't know the band's width, so until
  // it is measured the lockup is placed by CSS alone (`--projector-first-apex`, globals.css), at the
  // spot the measured layout is about to give it, and the beam (which needs the real width) stays
  // dark. The wordmark therefore never jumps when the app starts; the beam then lights up. Both
  // measures run in LAYOUT effects so a client-side navigation paints the settled header at once.
  const [measured, setMeasured] = useState(false);

  // Measure "Wiki"'s real advance once (refines the SSR estimate to the real Georgia glyph width).
  // Use `offsetWidth` (the LAYOUT width), NOT getBoundingClientRect().width: at narrow widths the
  // lockup is scaled down by `.projector-lockup-fit`, and getBoundingClientRect returns the
  // POST-transform (shrunken) width. Mixing that scaled width with the unscaled CUT_CX — and
  // feeding it to the scale's transform-origin — made the computed aperture x diverge from where
  // the cutout actually renders, landing the beam apex LEFT of the "+". offsetWidth ignores the
  // ancestor transform, so apertureX is the true unscaled aperture offset and (since the scale's
  // transform-origin is this same apertureX) the cutout stays exactly on the apex at every width.
  useLayoutEffect(() => {
    if (wikiRef.current) {
      const w = wikiRef.current.offsetWidth;
      if (w > 0) setApertureX(w + 2 + CUT_CX); // "Wiki" advance + block margin + cut inset
    }
  }, []);

  // Track the band's real width (resize-aware) so the beam stays true-scale to the actual viewport
  // and the apex tracks the layout-driven aperture. The centered ↔ left-anchored decision is made
  // from `cw` against the `narrowBelow` threshold by `computeWordmarkAnchor` below (#144).
  //
  // The header has three forms, each with its own element: the full band, the small mark (`squeeze`), and
  // the empty layer while the phone search is open (`suppressWordmark`). This ref goes on all three, and
  // the measuring moves with it, so the header still fits after a phone is turned. React attaches a ref
  // in the same step as a layout effect, before the browser paints.
  const measureRef = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      // Guard on w>0: jsdom (and pre-layout) reports 0 — keep the SSR fallback (centered desktop)
      // rather than flip to narrow on a bogus zero width.
      if (w > 0) {
        setCw(w);
        setMeasured(true);
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The live apex x in px (= the aperture x), via the pure placement helper (lib/header/anchor.ts —
  // the #144 offline verification gate). Three regimes, in priority order: an explicit projectionX
  // (≥ lg seam-on-divider) wins; otherwise the lockup is LEFT-anchored below `narrowBelow` (apex =
  // leftInset + apertureX) and CENTERED at/above it (apex = cw/2). `narrowBelow` is host-driven:
  // DEFAULT_NARROW_BELOW (md, 768) for the landing hero / Home, `lg` (1024) for the scroll-aware
  // Topic host so the self-contained left-anchored regime covers the whole `< lg` band (#144). The
  // #72 Topic host passes a larger leftInset so the self-contained lockup clears the upper-left
  // search (DEFECT-A); it has no effect when projectionX is set.
  const leftInset = geometry?.leftInset ?? LANDING_PAD_X;
  const narrowBelow = geometry?.narrowBelow ?? DEFAULT_NARROW_BELOW;
  const { apexX } = computeWordmarkAnchor({
    cw,
    viewportWidth: cw,
    narrowBelow,
    apertureX,
    leftInset,
    projectionX: projectionXFrac,
  });

  // #96: scroll-awareness is driven by the `continuous` flag — the host writes the `p`-derived CSS
  // vars (`--beam-opacity`, `--topic-burn-y`) and CSS/this component consume them, so the glow
  // fade-out (over the always-opaque flat card) and the band-height recession happen in lockstep
  // every frame with no boolean state here. `continuous` undefined (the landing page) ⇒ scrollAware
  // off: no flat layer, the beam is always lit (AC12 — unchanged).
  const scrollAware = continuous === true;

  // #72 DEFECT-A — the squeeze (scroll-aware host only): below SQUEEZE_BREAKPOINT the full lockup
  // would crowd the upper-left search, so collapse the wordmark to the Tier-D glyph tile (design
  // §5.5/§5.6). `cw > 0` guards against the SSR/jsdom zero-width false-positive (keep the full
  // lockup until a real width is measured). Only the scroll-aware Topic host squeezes. This is the
  // COLLAPSED-search projector-layer squeeze (unchanged); while the narrow search is OPEN the whole
  // projector is suppressed instead (see `suppressWordmark` below).
  const squeeze = scrollAware && cw > 0 && cw < SQUEEZE_BREAKPOINT;

  // topic-mobile-search §3.2 — while the narrow (< md) search disclosure is OPEN the Topic host sets
  // `suppressWordmark`: the projector layer renders NOTHING (no lit lockup, no beam, no glyph), so no
  // gold cone and no stray mark ever sits behind the open field (AC4). The "+" wordmark for that
  // state is hosted by the host as a chrome-row flex child in the middle (the same `GlyphTile` mark,
  // exported below — no fork, AC1). Only meaningful on the scroll-aware host; on close this clears and
  // the normal `p`-driven lockup/beam returns. The wrapper keeps the band's pointer-events-none /
  // forced-colors-flat shape so layout/clicks are unchanged — it is simply an empty projector layer.
  if (scrollAware && suppressWordmark) {
    return (
      <div
        ref={measureRef}
        aria-hidden="true"
        className={`header-projector forced-colors-flat pointer-events-none ${className}`}
      />
    );
  }

  // ── Tier D — the glyph tile alone (favicon/app-icon scale). Defined-but-minimal. ──
  if (variant === "glyph") {
    return (
      <Container as={as} href={href} accessibleName={accessibleName} className={className}>
        <span aria-hidden="true" className="inline-flex">
          <GlyphTile />
        </span>
      </Container>
    );
  }

  // ── Tier C — the plain flat lockup (also the forced-colors fallback). ──
  if (variant === "lockup-flat") {
    return (
      <Container as={as} href={href} accessibleName={accessibleName} className={`header-projector ${className}`}>
        <Lockup lit={false} uid={uid} />
      </Container>
    );
  }

  // ── Tier B — lockup + lit aperture, NO beam (nowhere to flare). ──
  if (variant === "lockup-lit") {
    return (
      <Container as={as} href={href} accessibleName={accessibleName} className={`header-projector ${className}`}>
        <Lockup lit={true} uid={uid} />
      </Container>
    );
  }

  // ── Tier A — the full projector. On the LANDING page this renders at EVERY width (no
  // tier-drop — design §4.7 / §7); the beam is drawn TRUE-SCALE at the real band width with the
  // apex on the live aperture x and ASYMMETRICAL arms. The header is ONE row at
  // every width — the lockup is centered on desktop / LEFT-anchored at narrow (the auth control
  // sits at the right in the page host); there is NO top strip and NO folded second row. The
  // Tier B/C wrappers below remain DEFINED for the future Topic-page shared header (and
  // forced-colors, §8.5). `forced-colors: active` forces the flat Tier-C lockup via
  // `forced-colors-flat` (globals.css) — the burn-to-white/gold cannot survive a forced palette.
  // #72/#96 DEFECT-B: when the Topic host sets `continuous`, the SAME instance owns the cross-fade.
  // Both the lit lockup and the flat slim lockup are positioned at the IDENTICAL origin (the live
  // apexX + the same `translate(-apertureX,-50%)`), so only opacity ever animates between them —
  // there is never a second wordmark at a different x. The opacities are the host's `p`-derived CSS
  // vars; there is no mid-transition boolean here — only `p`.
  // The shared lockup-origin style — both layers use it verbatim so they co-locate exactly.
  const lockupOriginStyle: React.CSSProperties = {
    left: measured ? apexX : "var(--projector-first-apex)",
    top: cyMid,
    transform: `translate(${-apertureX}px, -50%)`,
  };
  // The two lockup measures the first-paint placement rules (globals.css) build on.
  const firstPaintVars = {
    "--projector-aperture-x": `${apertureX}px`,
    "--projector-seam-offset": `${APERTURE_SEAM_OFFSET}px`,
  } as React.CSSProperties;

  // #72 DEFECT-A — the squeeze fallback (scroll-aware host, < SQUEEZE_BREAKPOINT). Render ONLY the
  // Tier-D glyph tile as the home link, left-anchored at `leftInset` (clear of the upper-left
  // search) and vertically centred on the wordmark row — no beam, no full lockup — so the search +
  // auth always have room (design §5.5/§5.6, DQ-2). It is the same accessible "wiki+" → / link.
  if (scrollAware && squeeze) {
    return (
      <div className={`header-projector forced-colors-flat pointer-events-none ${className}`}>
        <div ref={measureRef} className="relative w-full" style={{ minHeight: cyMid * 2 }}>
          <Link
            href={href ?? "/"}
            aria-label={accessibleName}
            data-projector-squeeze=""
            className="focus-on-picture pointer-events-auto absolute inline-flex items-center"
            style={{ left: leftInset, top: cyMid, transform: "translateY(-50%)" }}
          >
            <span aria-hidden="true" className="inline-flex">
              <GlyphTile />
            </span>
          </Link>
        </div>
      </div>
    );
  }

  // The Tier-A inner tree (band + beam + lit lockup + — on the scroll-aware host — the flat slim
  // lockup link). On the LANDING host (`!scrollAware`) the whole projector is wrapped in the
  // `Container` link (as today, AC12). On the scroll-aware Topic host the band is a decorative,
  // pointer-events-none `div` and the INTERACTIVE home link is only the flat lockup box inside —
  // so the projector never covers / intercepts the search or auth (DEFECT-A).
  const tierA = (
    <>
      {/* The full projector with the two-temperature band + true-scale beam — shown at EVERY
          width (no `hidden lg:block` drop, no top strip). The lockup is positioned by the
          live apex x, so on narrow widths it sits LEFT (apex left-of-center → short left arm,
          long right arm) and on desktop it is centered (apex at cw/2 → arms ~equal) — design
          §4.3/§4.7. Exposes `--projector-apex-x` so the beam and lockup share the exact apex.
          On the SCROLL-AWARE Topic host the whole projector band is decorative + pointer-events-
          none; the interactive home link is ONLY the lockup-sized box below, so it never covers /
          intercepts the search or auth (DEFECT-A pointer-events fix). */}
      <div
        className="tier-a projector-placed block"
        data-measured={measured}
        style={{
          ...firstPaintVars,
          ["--projector-apex-x" as string]: `${apexX.toFixed(1)}px`,
        }}
      >
        {/* The full-bleed two-temperature header band. min-height holds the flare room. */}
        <div ref={measureRef} className="projector-band relative w-full" style={{ minHeight: burnY }}>
          {/* cool fluorescent field above the burn boundary. #96 crux (§4.2): on the scroll-aware
              host the boundary is the LIVE band height (`--topic-burn-y`), not a fixed `burnY`, so
              the cool→white internal edge is pinned to the band's bottom edge at every `p` and no
              independently-scrolling grey/white seam can form (defect #1). On the scroll-aware host
              the field also BURNS to content-white over its last few px (`.projector-coolfield-burn`)
              so the FULL-WIDTH band bottom is `#ffffff` — matching the white page top under the lamp
              — with no `#fafbfe`/`#ffffff` temperature hairline at the header/page seam (#96 fix
              round). The burn is a continuous gradient pinned to the same live bottom edge, so it
              adds no second hard edge. Home keeps the flat cool fill (AC12 — unchanged). */}
          <span
            aria-hidden="true"
            className={`absolute inset-x-0 top-0 ${
              scrollAware
                ? "projector-coolfield-burn"
                : "bg-[var(--color-header-field)]"
            }`}
            style={{ height: scrollAware ? "var(--topic-burn-y)" : burnY }}
          />
          {/* the burn-to-background fill from the burn boundary down — bright white light on BOTH
              hosts (--projector-burn-bg: #FFFFFF, spec Decision 2 / AC6). On Topic the page top is a
              white→grey illumination falloff (.topic-illum) so the white beam meets a white page top
              with no seam; the page, not the beam, falls off to grey just under the lamp. Its top
              tracks the same live burn boundary as the cool field above (#96 §4.2). */}
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bg-[var(--projector-burn-bg)]"
            style={{ top: scrollAware ? "var(--topic-burn-y)" : burnY, bottom: 0 }}
          />

          {/* The geometric "+" beam — true-scale stem + fixed 0.6 angle + ASYMMETRICAL arms,
              each drawn to its own real edge; the bottom extends below burnY and CLIPS at burnY
              so no horizontal gold line is drawn at the boundary (design §4.7). On the scroll-aware
              host the beam fades out as `p` rises (the `.projector-beamfade` opacity reads the host's
              `--beam-opacity` var; reduced motion handled in globals.css). */}
          {fullBleed && (
            <span
              aria-hidden={scrollAware ? true : undefined}
              className={scrollAware ? "projector-beamfade" : undefined}
            >
              <Beam
                cw={cw}
                burnY={burnY}
                apexY={cyMid}
                beamSlope={beamSlope}
                crossUp={crossUp}
                edgeInset={edgeInset}
                apexX={apexX}
              />
            </span>
          )}

          {/* The LIT lockup, placed so its APERTURE sits exactly on the live apex x (design §4.3):
              left = apexX, then translate left by the aperture-within-lockup offset so the
              aperture (not the lockup midpoint) lands on the apex. The beam projects straight
              down from the lamp. The inner `.projector-lockup-fit` SCALES the lockup down on the
              smallest phones (transform-origin = the aperture so the apex stays put) BEFORE the
              auth is allowed to wrap (§7.5). On the scroll-aware host it fades out as `p` rises. */}
          <div
            className={`absolute ${
              scrollAware ? "projector-litlockup" : ""
            }`}
            // z above the flat lockup: the lit layer (the glow) fades out ON TOP of the always-
            // opaque flat card beneath, so only the glow disappears while the card stays solid.
            style={{ ...lockupOriginStyle, zIndex: 2 }}
            aria-hidden={scrollAware ? true : undefined}
          >
            <span
              className="projector-lockup-fit block"
              style={{ transformOrigin: `${apertureX}px center` }}
            >
              <Lockup lit={true} uid={`${uid}-a-${reactId}`} wikiRef={wikiRef} />
            </span>
          </div>

          {/* #72/#96 — the FLAT slim lockup, only on the scroll-aware Topic host. It is positioned at
              the IDENTICAL origin as the lit lockup (`lockupOriginStyle`) so there is no horizontal
              jump and no double wordmark (DEFECT-B). It is ALWAYS fully opaque (the stable card) and
              sits BENEATH the lit layer, so the lit glow fading on top reveals this identical card
              rather than letting the card wash out. It is the INTERACTIVE home link (pointer-events
              restored on the link, the band being pointer-events-none); the lit layer above is
              decoration. It stays in the DOM + focusable in BOTH states so the wordmark is always a
              reachable "wiki+" → / link (AC3/AC13). */}
          {scrollAware && (
            <Link
              href={href ?? "/"}
              aria-label={accessibleName}
              className="projector-flatlockup focus-on-picture pointer-events-auto absolute"
              // Beneath the lit layer (z below it): the flat card is the ALWAYS-opaque stable
              // wordmark + home link; the lit glow fades away above it to reveal this identical card.
              style={{ ...lockupOriginStyle, zIndex: 1 }}
            >
              <span
                className="projector-lockup-fit block"
                style={{ transformOrigin: `${apertureX}px center` }}
              >
                <Lockup lit={false} uid={`${uid}-flat-${reactId}`} />
              </span>
            </Link>
          )}
        </div>
      </div>

      {/* Tier B — lit lockup, no beam. DEFINED for the future Topic-page shared header; the
          landing page does NOT show this (it stays Tier A at every width). Hidden except under
          forced-colors-flat's flip (which forces Tier C). */}
      <div className="tier-b hidden bg-[var(--color-header-field)] px-4 pb-1 pt-3">
        <Lockup lit={true} uid={`${uid}-b`} />
      </div>

      {/* Tier C — the flat lockup: what the landing host shows under forced-colors and on the dark
          skin. It sits at the SAME origin as the lit lockup (same placement rules, same wordmark
          row), so switching skins never moves the logo and it stays level with the login button. */}
      <div
        className="tier-c projector-placed relative hidden bg-[var(--color-header-field)]"
        style={{ ...firstPaintVars, height: cyMid * 2 + 16 }}
      >
        <span
          className="absolute"
          // Always placed by CSS: the band this component measures belongs to Tier A, which is hidden
          // while this tier shows, so a measured x could go stale after a resize.
          style={{ ...lockupOriginStyle, left: "var(--projector-first-apex)" }}
        >
          <span
            className="projector-lockup-fit block"
            style={{ transformOrigin: `${apertureX}px center` }}
          >
            <Lockup lit={false} uid={`${uid}-c`} />
          </span>
        </span>
      </div>
    </>
  );

  // The LANDING host (`!scrollAware`) wraps the whole projector in the Container link (as today —
  // AC12 unchanged). The scroll-aware Topic host renders the band as a decorative, pointer-events-
  // none div (`aria-hidden`); its interactive home link is the flat lockup box inside `tierA`.
  if (scrollAware) {
    // NOT aria-hidden on the wrapper — the flat lockup link inside MUST stay in the a11y tree
    // (AC3/AC13). Each DECORATIVE layer (beam, lit lockup) is aria-hidden individually; the band
    // is pointer-events-none so only the flat lockup link (pointer-events-auto) is interactive.
    return (
      <div className={`header-projector forced-colors-flat pointer-events-none ${className}`}>
        {tierA}
      </div>
    );
  }
  return (
    <Container
      as={as}
      href={href}
      accessibleName={accessibleName}
      className={`header-projector forced-colors-flat ${className}`}
    >
      {tierA}
    </Container>
  );
}

// ── Tier D glyph tile: the indigo "+" block alone. Exported so the Topic host can reuse the SAME
// mark as a chrome-row flex child while the narrow search is open (topic-mobile-search §3.2 — no
// fork, AC1). Decorative SVG (aria-hidden); the accessible name lives on the wrapping link. ──
export function GlyphTile() {
  const s = 28;
  const plus = plusPath(s / 2, s / 2, 4, 9);
  return (
    <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} aria-hidden="true" style={{ display: "block" }}>
      <rect x={1} y={1} width={s - 2} height={s - 2} fill="#676EB4" stroke="var(--color-hardbox)" strokeWidth={2} />
      <path d={plus} fill="#ffffff" />
    </svg>
  );
}

// ── The accessible-name container: ONE node carries `aria-label` (the mark is named "wiki+");
// every decorative layer inside is aria-hidden (design §8.1). `role="img"` on the div form so
// the accessible name is exposed without a child text node. ──────────────────
function Container({
  as,
  href,
  accessibleName,
  className,
  children,
}: {
  as: "div" | "a";
  href?: string;
  accessibleName: string;
  className: string;
  children: React.ReactNode;
}) {
  if (as === "a") {
    // `block` (not inline-block) so the link form is layout-equivalent to the `div` form for the
    // full-bleed projector band — the wordmark→home link (#72 AC3) must NOT shrink-wrap the band and
    // break the beam (the AC12 landing no-regression guarantee). The flat lockup in a flex row is a
    // block child of a flex item, which is harmless.
    return (
      <Link
        href={href ?? "#"}
        aria-label={accessibleName}
        className={`focus-on-picture relative block ${className}`}
      >
        {children}
      </Link>
    );
  }
  return (
    <div role="img" aria-label={accessibleName} className={className}>
      {children}
    </div>
  );
}
