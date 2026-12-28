import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as nextAuth from "next-auth/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Third review of the UX joy pass: /contribute where the browser keeps nothing, when the tab closes, and with a
// login that ends or changes hands while a form is open (docs/specs/ux-joy-pass.md AC16, AC28, AC38).

const store = vi.hoisted(() => ({ upsertTopic: vi.fn(), addClip: vi.fn() }));
vi.mock("@/lib/data", () => ({ store }));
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
const add = () => screen.getByRole("button", { name: "Add clip" });

type Session = ReturnType<typeof nextAuth.useSession>;
const signedIn = (contributorId: number) =>
  ({
    data: { user: { contributorId, username: `Person${contributorId}` } },
    status: "authenticated",
  }) as unknown as Session;
const signedOut = {
  data: null,
  status: "unauthenticated",
} as unknown as Session;
const as = (session: Session) =>
  vi.spyOn(nextAuth, "useSession").mockReturnValue(session);

function visit() {
  cleanup();
  window.history.replaceState(null, "", "/contribute");
  return render(<ContributePage />);
}
async function fillIn(words = "Half a sentence") {
  await userEvent.type(topic(), "Q146");
  await userEvent.type(video(), LINK);
  await userEvent.type(note(), words);
}

beforeEach(() => {
  store.upsertTopic
    .mockReset()
    .mockResolvedValue({ qid: "Q146", title: "Cat" });
  store.addClip.mockReset().mockResolvedValue({ id: "1" });
});
afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("/contribute in a browser that keeps nothing", () => {
  const storageOff = () =>
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    });

  it("can be filled in and sent, and starts empty the next time", async () => {
    storageOff();
    visit();
    await fillIn();
    expect(note()).toHaveValue("Half a sentence");
    await userEvent.click(add());
    expect(
      await screen.findByRole("heading", { name: "Clip added." }),
    ).toHaveFocus();
    expect(store.addClip).toHaveBeenCalledTimes(1);
    visit();
    expect(note()).toHaveValue("");
  });

  it("still shows how a save ends that the reader left and came back to", async () => {
    storageOff();
    let resolve!: (saved: object) => void;
    store.addClip.mockReturnValue(new Promise((yes) => (resolve = yes)));
    visit();
    await fillIn();
    await userEvent.click(add());
    await waitFor(() => expect(store.addClip).toHaveBeenCalledTimes(1));
    visit();
    expect(note()).toHaveValue("Half a sentence");
    await act(async () => resolve({ id: "1" }));
    expect(screen.getByRole("heading", { name: "Clip added." })).toHaveFocus();
  });
});

describe("closing the tab on /contribute (AC16)", () => {
  /** Whether the browser asks first. */
  const asks = () =>
    !fireEvent(window, new Event("beforeunload", { cancelable: true }));

  it("asks first while there is a note that isn't on its way", async () => {
    let resolve!: (saved: object) => void;
    store.addClip.mockReturnValue(new Promise((yes) => (resolve = yes)));
    visit();
    expect(asks()).toBe(false);
    await userEvent.type(topic(), "Q146");
    expect(asks()).toBe(false);
    await userEvent.type(video(), LINK);
    await userEvent.type(note(), "Half a sentence");
    expect(asks()).toBe(true);
    await userEvent.click(add());
    await waitFor(() => expect(store.addClip).toHaveBeenCalledTimes(1));
    expect(asks()).toBe(false);
    await act(async () => resolve({ id: "1" }));
    expect(asks()).toBe(false);
  });
});

describe("/contribute when the login ends or changes hands with a form open", () => {
  it("keeps the note through a login that ran out and came back", async () => {
    as(signedIn(1));
    const page = visit();
    await fillIn();
    as(signedOut);
    page.rerender(<ContributePage />);
    expect(note()).toHaveValue("Half a sentence");
    as(signedIn(1));
    page.rerender(<ContributePage />);
    expect(note()).toHaveValue("Half a sentence");
    visit();
    expect(note()).toHaveValue("Half a sentence");
  });

  it("keeps what is on the screen there, and for the account that is logged in now only", async () => {
    as(signedIn(1));
    const page = visit();
    await fillIn();
    as(signedOut);
    page.rerender(<ContributePage />);
    as(signedIn(2));
    page.rerender(<ContributePage />);
    expect(note()).toHaveValue("Half a sentence");
    visit();
    expect(note()).toHaveValue("Half a sentence");
    as(signedIn(1));
    visit();
    expect(note()).toHaveValue("");
  });

  it("shows nobody what another account has typed", async () => {
    as(signedIn(1));
    visit();
    await fillIn();
    as(signedIn(2));
    visit();
    expect(note()).toHaveValue("");
    as(signedIn(1));
    visit();
    expect(note()).toHaveValue("Half a sentence");
  });
});
