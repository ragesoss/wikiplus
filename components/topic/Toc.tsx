"use client";

import { useId, useState } from "react";
import { pluralize } from "@/lib/format";
import { useMediaQuery } from "@/lib/ui/useMediaQuery";

// Table of Contents (design §5.4 / §6.7; issue #60 §5.2 — dual counts). "＋ General"
// first, then a row per section indented by level.
//
// A row carries BOTH a curated count and a suggested count, and renders BOTH badges where a section
// has both (curated-first, matching the body order). A solid indigo `{c}` is the curated count; a
// dashed-outline violet `~{s}` is the suggested (unvetted) count. Each badge carries
// an `sr-only` word ("curated" / "suggested, unvetted") so the meaning is in the
// accessible name, never color/border-style alone (AC12/AC15). A row with neither a
// curated nor a suggested video shows just its title — no trailing badge.
//
// Below `lg` the page is one column and this list sits above the videos, so there it is a closed
// disclosure: the bar is a button that opens the list in place (docs/TOPIC_PAGE_DESIGN.md, "Contents").
export interface TocEntry {
  slug: string; // "__general" for the band row
  title: string;
  level: number;
  /** Curated clips anchored to this row (solid indigo `{c}`). */
  curated: number;
  /** Remaining suggestions anchored to this row (dashed violet `~{s}`). */
  suggested: number;
}

const BAR = "border-hardbox bg-brand text-white";

export function Toc({
  entries,
  currentSlug,
  onGo,
  bodyClassName = "max-h-[55vh]",
}: {
  entries: TocEntry[];
  currentSlug: string | null;
  onGo: (slug: string) => void;
  bodyClassName?: string;
}) {
  // One column below `lg` (1024px), the width where the plus side stops sitting beside the article.
  const oneColumn = useMediaQuery("(max-width: 1023px)");
  // The reader's choice. Going to a section leaves it alone: closing the list would move the page
  // under the jump.
  const [opened, setOpened] = useState(false);
  const listId = useId();
  if (entries.length === 0) return null;

  const open = !oneColumn || opened;
  const sections = entries.filter((e) => e.slug !== "__general").length;

  return (
    <nav aria-label="Table of contents" className="plus-card">
      {oneColumn ? (
        <button
          type="button"
          onClick={() => setOpened((v) => !v)}
          aria-expanded={open}
          aria-controls={listId}
          className={`flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left ${BAR} ${
            open ? "border-b-2" : ""
          }`}
        >
          <span className="plus-disp text-base font-bold">Contents</span>
          {sections > 0 && (
            <span className="text-[13px] font-semibold">
              {pluralize(sections, "section")}
            </span>
          )}
          <span
            aria-hidden
            className={`ml-auto text-lg leading-none transition-transform motion-reduce:transition-none ${
              open ? "rotate-180" : ""
            }`}
          >
            ▾
          </span>
        </button>
      ) : (
        <div className={`border-b-2 px-3 py-2 ${BAR}`}>
          <span className="plus-disp text-base font-bold">Contents</span>
        </div>
      )}
      <ul
        id={listId}
        hidden={!open}
        className={`overflow-y-auto px-2 py-2 text-[13px] ${bodyClassName}`}
      >
        {entries.map((e) => {
          const isBand = e.slug === "__general";
          const indent = isBand ? 0 : Math.max(0, (e.level - 2) * 12);
          const cur = currentSlug === e.slug;
          const hasCurated = e.curated > 0;
          const hasSuggested = e.suggested > 0;
          return (
            <li key={e.slug}>
              <a
                href={`#${isBand ? "general-band" : "sec-" + e.slug}`}
                onClick={(ev) => {
                  ev.preventDefault();
                  onGo(e.slug);
                }}
                style={{ paddingLeft: indent }}
                className={`flex min-h-[44px] items-center justify-between gap-2 rounded px-1 py-1 font-semibold hover:text-brand lg:min-h-0 ${
                  cur ? "text-brand" : "text-ink-plus"
                }`}
              >
                <span className="truncate">
                  {isBand ? "＋ General" : e.title}
                </span>
                {/* The badge cluster (§5.2): curated-first, then suggested. Both render
                    where a row has both; either alone where a row has only one. A row with
                    NEITHER a curated nor a suggested video shows just its title — no trailing
                    badge (the TOC is article navigation with optional video counts; a per-row
                    "no video" label is unnecessary). */}
                {(hasCurated || hasSuggested) && (
                  <span className="flex shrink-0 items-center gap-1">
                    {hasCurated && (
                      <span
                        title={pluralize(e.curated, "curated video")}
                        className="shrink-0 border-2 border-hardbox bg-surface-raised px-1.5 text-[10px] font-bold text-brand"
                      >
                        {e.curated}
                        <span className="sr-only"> curated</span>
                      </span>
                    )}
                    {hasSuggested && (
                      <span
                        title={pluralize(e.suggested, "unvetted suggestion")}
                        className="shrink-0 border-2 border-dashed border-violet bg-surface-raised px-1.5 text-[10px] font-bold text-violet"
                      >
                        ~{e.suggested}
                        <span className="sr-only"> suggested, unvetted</span>
                      </span>
                    )}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
