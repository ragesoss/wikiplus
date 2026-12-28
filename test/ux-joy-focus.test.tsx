import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ModalShell } from "@/components/topic/ModalShell";
import { controlInUse } from "@/lib/ui/controlInUse";
import { topWindow } from "@/lib/ui/openWindows";
import { useFocusRescue } from "@/lib/ui/useFocusRescue";

// Where the keyboard focus goes (docs/design/ux-joy-pass.md §5.4). A window gives it back when it closes, and
// a control that leaves the page hands it on. `fireEvent.click` presses a button the way Safari does: the
// button isn't focused.

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => fireEvent.click(button(name));
/** Presses a button the way other browsers do: it gets the focus first. */
const focusAndPress = (name: string) => {
  button(name).focus();
  press(name);
};
const escape = () => fireEvent.keyDown(document, { key: "Escape" });

describe("Windows on top of each other", () => {
  function Page() {
    const [list, setList] = useState(false);
    const [note, setNote] = useState(false);
    return (
      <>
        <button onClick={() => setList(true)}>Open the list</button>
        {list && (
          <ModalShell onClose={() => setList(false)} ariaLabel="The list">
            <button onClick={() => setNote(true)}>Write a note</button>
          </ModalShell>
        )}
        {note && (
          <ModalShell onClose={() => setNote(false)} ariaLabel="The note">
            <button onClick={() => setList(false)}>Close the list</button>
          </ModalShell>
        )}
      </>
    );
  }
  const names = () =>
    screen.queryAllByRole("dialog").map((w) => w.getAttribute("aria-label"));
  function openBoth() {
    render(<Page />);
    focusAndPress("Open the list");
    focusAndPress("Write a note");
  }

  it("close one at a time on Esc, and each gives the focus back to what opened it", () => {
    openBoth();
    escape();
    expect(names()).toEqual(["The list"]);
    expect(button("Write a note")).toHaveFocus();
    escape();
    expect(names()).toEqual([]);
    expect(button("Open the list")).toHaveFocus();
  });

  it("hold the page still until the last one has closed, and then put it back as it was", () => {
    document.body.style.overflow = "clip";
    openBoth();
    press("Close the list"); // The lower one goes first.
    expect(document.body.style.overflow).toBe("hidden");
    escape();
    expect(document.body.style.overflow).toBe("clip");
    document.body.style.overflow = "";
  });

  it("find their way back when the window that opened them is gone", () => {
    openBoth();
    press("Close the list");
    expect(names()).toEqual(["The note"]);
    escape();
    expect(button("Open the list")).toHaveFocus();
  });

  it("give the focus back in Safari too, which doesn't focus what was tapped", () => {
    render(<Page />);
    press("Open the list");
    escape();
    expect(button("Open the list")).toHaveFocus();
  });
});

describe("The control in use", () => {
  it("is the one that was tapped, until the reader goes somewhere else", () => {
    render(
      <main tabIndex={-1}>
        <button>
          <span>Tapped</span>
        </button>
        <input aria-label="field" />
      </main>,
    );
    fireEvent.click(screen.getByText("Tapped"));
    screen.getByRole("main").focus();
    expect(controlInUse()).toBe(button("Tapped"));
    screen.getByLabelText("field").focus();
    expect(controlInUse()).toBe(screen.getByLabelText("field"));
  });
});

describe("Handing the focus on", () => {
  /** A card whose button takes the card away, now or when `save` ends, with or without a window in front. */
  function Page({ save = () => {} }: { save?: () => Promise<void> | void }) {
    const [card, setCard] = useState(true);
    const [asking, setAsking] = useState(false);
    const [, update] = useState(0);
    const rescue = useFocusRescue();
    const remove = async () => {
      const from = topWindow();
      await save();
      rescue(() => screen.getByRole("heading").focus(), from);
      setCard(false);
      setTimeout(() => setAsking(false), 0);
    };
    return (
      <main tabIndex={-1}>
        <h2 tabIndex={-1}>The list</h2>
        <button onClick={() => update((n) => n + 1)}>Elsewhere</button>
        {card && (
          <div>
            <button onClick={remove}>Remove</button>
            <button onClick={() => setAsking(true)}>Remove…</button>
          </div>
        )}
        {asking && (
          <ModalShell onClose={() => setAsking(false)} ariaLabel="Sure?">
            <button onClick={remove}>Yes, remove</button>
          </ModalShell>
        )}
      </main>
    );
  }
  const heading = () => screen.getByRole("heading");
  /** Lets what is under way end, and the updates after it. */
  const settle = () => act(() => new Promise((r) => setTimeout(r, 5)));

  it("happens when the focused control leaves the page", async () => {
    render(<Page />);
    focusAndPress("Remove");
    await settle();
    expect(heading()).toHaveFocus();
  });

  it("happens when a tapped control leaves the page, focused or not", async () => {
    const { unmount } = render(<Page />);
    press("Remove");
    await settle();
    expect(heading()).toHaveFocus();
    unmount();

    render(<Page />);
    screen.getByRole("main").focus(); // Where Safari puts the focus instead.
    press("Remove");
    await settle();
    expect(heading()).toHaveFocus();
  });

  it("waits for the window the update came from to close", async () => {
    render(<Page />);
    focusAndPress("Remove…");
    focusAndPress("Yes, remove");
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(heading()).toHaveFocus();
  });

  it("doesn't happen to a reader who has gone on to something else", async () => {
    let end!: () => void;
    render(<Page save={() => new Promise((resolve) => (end = resolve))} />);
    focusAndPress("Remove");
    focusAndPress("Elsewhere");
    await act(async () => end());
    await settle();
    expect(screen.queryByText("Remove")).toBeNull();
    expect(button("Elsewhere")).toHaveFocus();

    // And it isn't left waiting for the next thing that goes.
    const moved = vi.spyOn(heading(), "focus");
    press("Elsewhere");
    act(() => button("Elsewhere").blur());
    await settle();
    expect(moved).not.toHaveBeenCalled();
  });
});
