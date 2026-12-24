import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeaderProjector } from "@/components/wordmark/HeaderProjector";

describe("The header on a phone that is turned (AC31)", () => {
  // The observers the header holds, by the element each one watches.
  const watched = new Map<Element, () => void>();
  let width = 0;

  class FakeResizeObserver {
    private el?: Element;
    constructor(private readonly run: () => void) {}
    observe(el: Element) {
      this.el = el;
      watched.set(el, this.run);
    }
    unobserve() {}
    disconnect() {
      if (this.el) watched.delete(this.el);
    }
  }

  function header(props: { suppressWordmark?: boolean } = {}) {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      () => ({ width }) as DOMRect,
    );
    const element = (over: { suppressWordmark?: boolean }) => (
      <HeaderProjector
        variant="projector"
        continuous
        as="a"
        href="/"
        accessibleName="wiki+"
        {...over}
      />
    );
    const view = render(element(props));
    return {
      ...view,
      show: (over: { suppressWordmark?: boolean }) =>
        view.rerender(element(over)),
    };
  }
  const turn = (to: number) =>
    act(() => {
      width = to;
      for (const run of [...watched.values()]) run();
    });
  const small = () => document.querySelector("[data-projector-squeeze]");
  const band = () => document.querySelector(".projector-band");

  afterEach(() => {
    watched.clear();
    vi.unstubAllGlobals();
  });

  it("goes from the small mark to the full one, and back", () => {
    width = 375;
    header();
    expect(small()).toBeInTheDocument();
    turn(667);
    expect(small()).toBeNull();
    expect(band()).toBeInTheDocument();
    turn(375);
    expect(small()).toBeInTheDocument();
  });

  it("still measures after the phone search was opened and closed", () => {
    width = 390;
    const { show } = header();
    show({ suppressWordmark: true });
    expect(band()).toBeNull();
    show({ suppressWordmark: false });
    expect(watched.has(band()!)).toBe(true);
    turn(340);
    expect(small()).toBeInTheDocument();
  });

  it("watches one element at a time, and none once it is gone", () => {
    width = 375;
    const { unmount } = header();
    turn(667);
    turn(375);
    expect(watched.size).toBe(1);
    unmount();
    expect(watched.size).toBe(0);
  });
});
