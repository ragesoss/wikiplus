import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { StripRow } from "@/components/topic/StripRow";

// Where the keyboard is (docs/TOPIC_PAGE_DESIGN.md, "Keyboard focus"; AC39). What needs real colors and a real
// layout is in e2e/keyboard-focus.spec.ts, and what the topic page does about its players in
// ux-joy-topic.test.tsx.

describe("The ring", () => {
  it("is drawn by the page-wide rule: no component styles one of its own", () => {
    // The search field has a cue of its own, and its input says so.
    const own = ["app", "components"]
      .flatMap((dir) =>
        readdirSync(dir, { recursive: true }).map((file) => `${dir}/${file}`),
      )
      .filter((file) => /\.tsx?$/.test(file) && !/TopicSearch/.test(file))
      .filter((file) =>
        /focus-visible:-?(outline|ring)\b/.test(readFileSync(file, "utf8")),
      );
    expect(own).toEqual([]);
  });
});

describe("Tab along the strip", () => {
  const CARD = 288;
  const GAP = 8;
  const EDGE = 60;

  /** Five cards in a row 1000 px wide, laid out by hand: jsdom has no layout. */
  function strip() {
    render(
      <StripRow prefersReduced>
        {[1, 2, 3, 4, 5].map((n) => (
          <li key={n}>
            <button>Play {n}</button>
            <button>Curate {n}</button>
          </li>
        ))}
      </StripRow>,
    );
    const row = screen.getByRole("list");
    row.style.paddingLeft = `${EDGE}px`;
    Object.defineProperty(row, "clientWidth", { value: 1000 });
    row.querySelectorAll("li").forEach((li, i) => {
      li.getBoundingClientRect = () =>
        new DOMRect(EDGE + i * (CARD + GAP) - row.scrollLeft, 0, CARD, 300);
    });
    const scrollTo = vi.fn((to: ScrollToOptions) => {
      row.scrollLeft = to.left!;
    });
    row.scrollTo = scrollTo as unknown as typeof row.scrollTo;
    return { row, scrollTo };
  }
  const tab = async (times: number, back = false) => {
    for (let i = 0; i < times; i++) await userEvent.tab({ shift: back });
  };

  it("leaves the row alone while the whole card shows", async () => {
    const { scrollTo } = strip();
    await tab(6); // The third card ends 60 px before the window does.
    expect(screen.getByRole("button", { name: "Curate 3" })).toHaveFocus();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("brings a card that is cut off wholly in, to a place where the row rests", async () => {
    const { row, scrollTo } = strip();
    await tab(7);
    expect(screen.getByRole("button", { name: "Play 4" })).toHaveFocus();
    expect(row.scrollLeft).toBe(CARD + GAP);
    await tab(1); // The same card's other button.
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("brings a card in from the other side too", async () => {
    const { row } = strip();
    await tab(9);
    row.scrollLeft = 3 * (CARD + GAP);
    await tab(5, true);
    expect(screen.getByRole("button", { name: "Curate 2" })).toHaveFocus();
    expect(row.scrollLeft).toBe(CARD + GAP);
  });

  it("doesn't move under a finger or a mouse", async () => {
    const { scrollTo } = strip();
    const button = screen.getByRole("button", { name: "Play 4" });
    // In jsdom a click counts as keyboard focus. In a browser it doesn't.
    const matches = button.matches.bind(button);
    button.matches = (selector: string) =>
      selector !== ":focus-visible" && matches(selector);
    await userEvent.click(button);
    expect(button).toHaveFocus();
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
