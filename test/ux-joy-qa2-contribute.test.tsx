import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// /contribute keeps what was typed for the tab (docs/specs/ux-joy-pass.md AC38), and lets go of it once the
// clip is published, also when the reader has already left the page by then.

const store = vi.hoisted(() => ({ upsertTopic: vi.fn(), addClip: vi.fn() }));
vi.mock("@/lib/data", () => ({ store }));
vi.mock("@/lib/embed/oembed", () => ({
  resolveOEmbedAction: vi.fn(async () => ({ ok: false })),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/contribute",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/wiki/article", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/wiki/article")>()),
  qidToTitle: vi.fn(async () => "Cat"),
}));

import ContributePage from "@/app/contribute/page";

const LINK = "https://www.youtube.com/watch?v=AAAAAAAAAAA";
const topic = () =>
  screen.getByLabelText<HTMLInputElement>("Topic Wikidata QID");
const video = () => screen.getByLabelText<HTMLInputElement>("Video URL");
const note = () => screen.getByLabelText<HTMLInputElement>(/Context note/);

/** Goes to the page, or back to it. */
function visit() {
  cleanup();
  window.history.replaceState(null, "", "/contribute");
  render(<ContributePage />);
}
async function fillIn() {
  await userEvent.type(topic(), "Q146");
  await userEvent.type(video(), LINK);
  await userEvent.type(note(), "Half a sentence");
}

beforeEach(() => {
  sessionStorage.clear();
  store.upsertTopic
    .mockReset()
    .mockResolvedValue({ qid: "Q146", title: "Cat" });
  store.addClip.mockReset().mockResolvedValue({ id: "1" });
  visit();
});
afterEach(() => {
  sessionStorage.clear();
});

describe("leaving /contribute while the clip is being added", () => {
  /** Presses "Add clip" and leaves the page. What it returns lets the save end. */
  async function leaveDuringSave() {
    let resolve!: (saved: object) => void;
    let reject!: (reason: Error) => void;
    store.addClip.mockReturnValue(
      new Promise((...ends) => ([resolve, reject] = ends)),
    );
    await fillIn();
    await userEvent.click(screen.getByRole("button", { name: "Add clip" }));
    await waitFor(() => expect(store.addClip).toHaveBeenCalledTimes(1));
    cleanup();
    return {
      succeed: () => act(async () => resolve({ id: "1" })),
      fail: () => act(async () => reject(new Error("offline"))),
    };
  }

  it("doesn't offer the published note again, which would publish it twice", async () => {
    const save = await leaveDuringSave();
    await save.succeed();
    visit();
    expect(note()).toHaveValue("");
    expect(topic()).toHaveValue("");
  });

  it("keeps the note when the save failed", async () => {
    const save = await leaveDuringSave();
    await save.fail();
    visit();
    expect(note()).toHaveValue("Half a sentence");
    expect(screen.getByRole("button", { name: "Add clip" })).toBeVisible();
  });

  it("and coming back before it is done shows how it ends, and can't add it twice", async () => {
    const save = await leaveDuringSave();
    visit();
    expect(note()).toHaveValue("Half a sentence");
    await userEvent.click(screen.getByRole("button", { name: "Adding…" }));
    expect(store.addClip).toHaveBeenCalledTimes(1);
    await save.succeed();
    expect(screen.getByRole("heading", { name: "Clip added." })).toHaveFocus();
    visit();
    expect(note()).toHaveValue("");
  });

  it("and coming back before it fails says so, with everything still in the form", async () => {
    // Also where the browser keeps nothing.
    vi.spyOn(Storage.prototype, "getItem").mockReturnValue(null);
    const save = await leaveDuringSave();
    visit();
    await save.fail();
    expect(screen.getAllByText(/Couldn't save your clip/)[0]).toBeVisible();
    expect(note()).toHaveValue("Half a sentence");
    expect(video()).toHaveValue(LINK);
    store.addClip.mockResolvedValue({ id: "1" });
    await userEvent.click(screen.getByRole("button", { name: "Add clip" }));
    await screen.findByRole("heading", { name: "Clip added." });
    expect(store.addClip).toHaveBeenCalledTimes(2);
  });
});

describe("what was typed on /contribute", () => {
  it("is still there before there is a note", async () => {
    await userEvent.type(topic(), "Q146");
    await userEvent.type(video(), LINK);
    visit();
    expect(topic()).toHaveValue("Q146");
    expect(video()).toHaveValue(LINK);
  });

  it.each([
    ["one with no note", { contextNote: null }],
    ["one with a number for a note", { contextNote: 5 }],
    ["a list", []],
    ["nothing", null],
    ["one with a stance that doesn't exist", { stance: "loud" }],
  ])("can't break the page when the stored form is %s", async (_, stored) => {
    await fillIn();
    const key = Object.keys(sessionStorage).find((k) =>
      k.startsWith("wikiplus.clip-draft"),
    )!;
    expect(key).toBeDefined();
    cleanup();
    sessionStorage.setItem(key, JSON.stringify(stored));
    expect(visit).not.toThrow();
    expect(video()).toBeVisible();
    // Nothing of it fits the form, so what is typed next starts from an empty one.
    await userEvent.type(note(), "x");
    expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual({
      qid: "",
      videoUrl: "",
      handle: "",
      contextNote: "x",
      stance: "explainer",
      accuracyFlag: "accurate",
    });
  });

  it("comes back as far as it fits", async () => {
    await fillIn();
    const [key] = Object.keys(sessionStorage);
    cleanup();
    const stored = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify({ ...stored, videoUrl: 7 }));
    visit();
    expect(note()).toHaveValue("Half a sentence");
    expect(video()).toHaveValue("");
  });
});
