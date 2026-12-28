import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as nextAuth from "next-auth/react";
import { useState } from "react";
import type { SubmitOutcome } from "@/components/topic/useCurateSubmit";
import type { Candidate, Clip } from "@/lib/data/types";

// Writing a note without losing it (docs/specs/ux-joy-pass.md): adding by link (AC15), the question
// before a note is discarded (AC16), what an expired login and the write limit say (AC28), a cursor that
// stays where the reader put it (AC29), and a form that is still filled in after a detour (AC38).

const resolveOEmbed = vi.hoisted(() => vi.fn());
vi.mock("@/lib/embed/oembed", () => ({ resolveOEmbedAction: resolveOEmbed }));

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
import { useRequireLogin } from "@/components/auth/useRequireLogin";
import { AddModal } from "@/components/topic/AddModal";
import { CurateModal } from "@/components/topic/CurateModal";
import { EditModal } from "@/components/topic/EditModal";
import { ModalShell } from "@/components/topic/ModalShell";
import { AuthRequiredError } from "@/lib/auth/require-session";
import { RateLimitedError } from "@/lib/auth/rate-limit";
import {
  isAuthRequired,
  isNoArticle,
  isRateLimited,
} from "@/lib/auth/auth-error";
import { NoArticleError } from "@/lib/server/wikipedia";

const sections = [{ slug: "glycolysis", title: "Glycolysis" }];
const creator = {
  handle: "@maker",
  name: "Maker",
  platform: "youtube" as const,
};
const candidate = {
  id: "cand_1",
  topicQid: "Q1",
  platform: "youtube",
  platformLabel: "YouTube",
  caption: "A suggestion",
  creator,
  general: true,
} as Candidate;
const clip = {
  ...candidate,
  id: "1",
  contextNote: "The published note.",
  stance: "explainer",
  accuracyFlag: "accurate",
} as unknown as Clip;

const LINK = "https://www.youtube.com/watch?v=AAAAAAAAAAA";
const OTHER_LINK = "https://www.youtube.com/watch?v=BBBBBBBBBBB";
const found = (title: string) => ({
  ok: true,
  meta: {
    title,
    authorName: "Maker",
    authorUrl: "https://www.youtube.com/@maker",
  },
});

type Submit = () => Promise<SubmitOutcome>;
const saved: Submit = async () => ({ outcome: "added" });

/** The three windows that hold a note, each opened and with something unsaved typed into it. */
const windows = {
  async Curate(onClose: () => void, onSubmit: Submit = saved) {
    render(
      <CurateModal
        candidate={candidate}
        sections={sections}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    await userEvent.type(note(), "Half a sentence");
  },
  async Add(onClose: () => void, onSubmit: Submit = saved) {
    render(
      <AddModal
        sections={sections}
        topicQid="Q1"
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    await pasteLink(LINK);
    await userEvent.type(
      await screen.findByPlaceholderText(/Separate fact/),
      "Half a sentence",
    );
  },
  async Edit(onClose: () => void, onSubmit: Submit = saved) {
    render(
      <EditModal
        clip={clip}
        sections={sections}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    await userEvent.type(note(), " More.");
  },
};
const everyWindow = Object.entries(windows);

const note = () =>
  screen.getByPlaceholderText<HTMLTextAreaElement>(/Separate fact/);
const linkField = () =>
  screen.getByPlaceholderText<HTMLInputElement>(/youtu\.be/);
const question = () => screen.queryByRole("alertdialog");

async function pasteLink(link: string) {
  await userEvent.clear(linkField());
  await userEvent.click(linkField());
  await userEvent.paste(link);
}

beforeEach(() => {
  resolveOEmbed.mockReset().mockResolvedValue(found("The video"));
  store.upsertTopic
    .mockReset()
    .mockResolvedValue({ qid: "Q146", title: "Cat" });
  store.addClip.mockReset().mockResolvedValue({});
});

describe("Adding by link (AC15)", () => {
  const open = (onSubmit = vi.fn(saved)) => {
    render(
      <AddModal
        sections={sections}
        topicQid="Q1"
        onClose={() => {}}
        onSubmit={onSubmit}
      />,
    );
    return onSubmit;
  };

  it("looks the link up when Enter is pressed in the field", async () => {
    open();
    await userEvent.type(linkField(), `${LINK}{Enter}`);
    expect(await screen.findByText("The video")).toBeInTheDocument();
    expect(resolveOEmbed.mock.calls).toEqual([["youtube", LINK]]);
  });

  it("looks a pasted link up without another click", async () => {
    open();
    await pasteLink(LINK);
    expect(await screen.findByText("The video")).toBeInTheDocument();
    expect(resolveOEmbed).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(note()).toHaveFocus());
  });

  it("waits for the button when the pasted text isn't a link we know, and for typing to finish", async () => {
    open();
    await pasteLink("https://example.org/video");
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.clear(linkField());
    await userEvent.type(linkField(), LINK);
    expect(resolveOEmbed).not.toHaveBeenCalled();
  });

  it("takes a link the way people type it, without the https://", async () => {
    await open();
    await userEvent.type(
      linkField(),
      "  youtube.com/watch?v=AAAAAAAAAAA {Enter}",
    );
    expect(await screen.findByText("The video")).toBeInTheDocument();
    expect(resolveOEmbed).toHaveBeenCalledWith(
      "youtube",
      "https://youtube.com/watch?v=AAAAAAAAAAA",
    );
  });

  it("says a link isn't recognized, ties the message to the field, and takes it back on the next edit", async () => {
    open();
    await userEvent.type(linkField(), "https://example.org/video{Enter}");
    const message = screen.getByRole("alert");
    expect(message).toHaveTextContent("Unrecognized link");
    expect(linkField()).toHaveAttribute("aria-invalid", "true");
    expect(linkField()).toHaveAccessibleDescription(message.textContent!);
    await userEvent.type(linkField(), "s");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(linkField()).not.toHaveAttribute("aria-invalid");
  });

  it("answers a pasted short share link at once, and keeps what was written", async () => {
    open();
    await windowsReadyToPublish();
    const written = note().value;
    expect(written).not.toBe("");
    await pasteLink("https://vm.tiktok.com/ZMh1abcd2/");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /^This is a short share link/,
    );
    expect(resolveOEmbed).toHaveBeenCalledTimes(1);

    await pasteLink("https://www.tiktok.com/@maker/video/7212345678901234567");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(resolveOEmbed).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(note()).toHaveValue(written));
  });

  it("never publishes on Enter in the link field", async () => {
    const onSubmit = open();
    await windowsReadyToPublish();
    await userEvent.type(linkField(), "{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("saves the link that was looked up, whatever the field says by then", async () => {
    const onSubmit = open(vi.fn(saved));
    await windowsReadyToPublish();
    await userEvent.type(linkField(), "&t=10");
    await userEvent.click(screen.getByRole("button", { name: /Add & curate/ }));
    const [[added]] = onSubmit.mock.calls as unknown as [[Clip]];
    expect(added.watchUrl).toBe(LINK);
  });

  it("keeps the note while another link is looked up, and can't publish until that one is found", async () => {
    open();
    await windowsReadyToPublish();
    let finish!: (result: unknown) => void;
    resolveOEmbed.mockReturnValueOnce(
      new Promise((resolve) => (finish = resolve)),
    );
    await pasteLink(OTHER_LINK);
    expect(note()).toHaveValue("A note.");
    expect(screen.getByRole("button", { name: /Add & curate/ })).toBeDisabled();
    finish(found("The other video"));
    expect(await screen.findByText("The other video")).toBeInTheDocument();
    expect(note()).toHaveValue("A note.");
    expect(screen.getByRole("button", { name: /Add & curate/ })).toBeEnabled();
  });

  async function windowsReadyToPublish() {
    await pasteLink(LINK);
    await userEvent.type(
      await screen.findByPlaceholderText(/Separate fact/),
      "A note.",
    );
    await userEvent.click(screen.getByRole("checkbox"));
  }
});

describe.each(everyWindow)(
  "An unsaved note in the %s window (AC16)",
  (name, open) => {
    const waysToClose: [string, () => Promise<unknown>][] = [
      ["Esc", () => userEvent.keyboard("{Escape}")],
      [
        "a click outside",
        async () => {
          fireEvent.mouseDown(screen.getByRole("dialog").parentElement!);
        },
      ],
      [
        "✕",
        () =>
          userEvent.click(screen.getAllByRole("button", { name: "Cancel" })[0]),
      ],
      ["Cancel", () => userEvent.click(screen.getByText("Cancel"))],
    ];

    it.each(waysToClose)("asks first on %s", async (_, close) => {
      const onClose = vi.fn();
      await open(onClose);
      await close();
      expect(onClose).not.toHaveBeenCalled();
      expect(question()).toHaveAccessibleName(
        name === "Edit" ? "Discard your changes?" : "Discard your note?",
      );
      expect(
        screen.getByRole("button", { name: "Keep writing" }),
      ).toHaveFocus();
      // Everything behind the question is out of reach, and still there.
      expect(note().closest("form")).toHaveAttribute("inert");
    });

    it("goes back to the note on Keep writing, on Esc, and on a click outside", async () => {
      const onClose = vi.fn();
      await open(onClose);
      const before = note().value;
      const answers = [
        () =>
          userEvent.click(screen.getByRole("button", { name: "Keep writing" })),
        () => userEvent.keyboard("{Escape}"),
        async () =>
          void fireEvent.mouseDown(screen.getByRole("dialog").parentElement!),
      ];
      for (const keepWriting of answers) {
        await userEvent.keyboard("{Escape}");
        expect(question()).toBeInTheDocument();
        await keepWriting();
        expect(question()).toBeNull();
        expect(note()).toHaveFocus();
        expect(note()).toHaveValue(before);
        expect(note().closest("form")).not.toHaveAttribute("inert");
      }
      expect(onClose).not.toHaveBeenCalled();
    });

    it("closes on Discard", async () => {
      const onClose = vi.fn();
      await open(onClose);
      await userEvent.keyboard("{Escape}");
      await userEvent.click(screen.getByRole("button", { name: "Discard" }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("makes the browser ask before the tab closes", async () => {
      await open(() => {});
      expect(
        fireEvent(window, new Event("beforeunload", { cancelable: true })),
      ).toBe(false);
    });

    it("asks nothing while the note is being saved: it is on its way", async () => {
      const onClose = vi.fn();
      await open(onClose, () => new Promise(() => {}));
      await userEvent.click(screen.getByRole("checkbox"));
      await userEvent.click(
        screen.getByRole("button", { name: /Publish|Add & curate|Save/ }),
      );
      await userEvent.click(screen.getByText("Cancel"));
      expect(question()).toBeNull();
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  },
);

describe("With nothing to lose (AC16)", () => {
  it.each([
    [
      "Curate",
      <CurateModal
        key="c"
        candidate={candidate}
        sections={sections}
        onClose={() => {}}
        onSubmit={saved}
      />,
    ],
    [
      "Add",
      <AddModal
        key="a"
        sections={sections}
        topicQid="Q1"
        onClose={() => {}}
        onSubmit={saved}
      />,
    ],
    [
      "Edit",
      <EditModal
        key="e"
        clip={clip}
        sections={sections}
        onClose={() => {}}
        onSubmit={saved}
      />,
    ],
  ])(
    "the %s window closes at once and the tab closes without a question",
    async (_, element) => {
      const onClose = vi.fn();
      render({ ...element, props: { ...element.props, onClose } });
      expect(
        fireEvent(window, new Event("beforeunload", { cancelable: true })),
      ).toBe(true);
      await userEvent.keyboard("{Escape}");
      expect(question()).toBeNull();
      expect(onClose).toHaveBeenCalledTimes(1);
    },
  );

  it("the Edit window asks only about a changed note", async () => {
    const onClose = vi.fn();
    render(
      <EditModal
        clip={clip}
        sections={sections}
        onClose={onClose}
        onSubmit={saved}
      />,
    );
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Stance" }),
      "opinion",
    );
    await userEvent.type(note(), "x{Backspace}");
    await userEvent.keyboard("{Escape}");
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("The browser's Back button over an unsaved note (AC16)", () => {
  const goBack = (cancelable: boolean, navigationType = "traverse") =>
    fireEvent(
      (window as unknown as { navigation: EventTarget })
        .navigation as unknown as Window,
      Object.assign(new Event("navigate", { cancelable }), { navigationType }),
    );

  beforeEach(() => {
    vi.stubGlobal("navigation", new EventTarget());
    return () => vi.unstubAllGlobals();
  });

  it("is held, and the window asks instead", async () => {
    await windows.Curate(() => {});
    expect(goBack(true)).toBe(false);
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
  });

  it("is left alone when the browser won't let a page hold it, and so are other moves", async () => {
    await windows.Curate(() => {});
    goBack(false);
    expect(goBack(true, "replace")).toBe(true);
    expect(question()).toBeNull();
  });
});

describe("The cursor (AC29)", () => {
  // Like a page: every update hands the window a new `onClose`.
  function Page() {
    const [open, setOpen] = useState(false);
    const [, update] = useState(0);
    return (
      <>
        <button onClick={() => setOpen(true)}>open</button>
        {open && (
          <ModalShell
            onClose={() => setOpen(false)}
            ariaLabel="A window"
            initialFocusSelector="input"
          >
            <input aria-label="first" />
            <input aria-label="second" onChange={() => update((n) => n + 1)} />
          </ModalShell>
        )}
      </>
    );
  }

  it("stays where the reader put it while the page updates", async () => {
    render(<Page />);
    await userEvent.click(screen.getByText("open"));
    expect(screen.getByLabelText("first")).toHaveFocus();
    await userEvent.type(screen.getByLabelText("second"), "words");
    expect(screen.getByLabelText("second")).toHaveValue("words");
    expect(screen.getByLabelText("second")).toHaveFocus();
  });

  it("goes back to what opened the window, without scrolling the page", async () => {
    render(<Page />);
    const opener = screen.getByText("open");
    await userEvent.click(opener);
    await userEvent.type(screen.getByLabelText("second"), "words");
    const focus = vi.spyOn(opener, "focus");
    await userEvent.keyboard("{Escape}");
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(opener).toHaveFocus();
  });
});

describe("What the server's refusals say (AC28)", () => {
  // What a production build leaves of a Server Action's error: a generic message and the digest.
  const inProduction = (err: { digest?: string }) =>
    Object.assign(
      new Error("An error occurred in the Server Components render."),
      {
        digest: err.digest,
      },
    );

  it("recognizes each from what reaches a browser in production", () => {
    expect(isAuthRequired(inProduction(new AuthRequiredError()))).toBe(true);
    expect(isRateLimited(inProduction(new RateLimitedError()))).toBe(true);
    expect(isNoArticle(inProduction(new NoArticleError()))).toBe(true);
    // Next.js can add its own code to a digest.
    expect(
      isAuthRequired({ digest: `${new AuthRequiredError().digest}@E394` }),
    ).toBe(true);
  });

  it("does not mistake one for the other, or anything else for either", () => {
    expect(isRateLimited(inProduction(new AuthRequiredError()))).toBe(false);
    expect(isAuthRequired(inProduction(new RateLimitedError()))).toBe(false);
    expect(isNoArticle(inProduction(new RateLimitedError()))).toBe(false);
    for (const err of [
      null,
      undefined,
      "AUTH_REQUIRED",
      new Error("DB down"),
      { digest: "2338104592" },
    ]) {
      expect(isAuthRequired(err)).toBe(false);
      expect(isRateLimited(err)).toBe(false);
      expect(isNoArticle(err)).toBe(false);
    }
  });

  it("asks to log in again in words that fit any action, and says it once", async () => {
    function Host() {
      const { showExpiredGate, gateElement } = useRequireLogin();
      return (
        <>
          <button onClick={() => showExpiredGate()}>act</button>
          {gateElement}
        </>
      );
    }
    render(<Host />);
    await userEvent.click(screen.getByText("act"));
    const prompt = screen.getByRole("dialog", { name: "Log in again" });
    expect(prompt).toHaveTextContent(
      "Your session ended, so that didn't go through. Log in, and you'll come right back to this page.",
    );
    expect(prompt).not.toHaveTextContent("please log in again");
    expect(
      within(prompt).getByRole("button", { name: /Log in with Wikipedia/ }),
    ).toBeInTheDocument();
  });

  it.each(everyWindow)(
    "the %s window keeps the note when the login ran out",
    async (_, open) => {
      const onClose = vi.fn();
      await open(onClose, async () => ({ outcome: "expired" }));
      const written = note().value;
      await userEvent.click(screen.getByRole("checkbox"));
      await userEvent.click(
        screen.getByRole("button", { name: /Publish|Add & curate|Save/ }),
      );
      expect(
        await screen.findByRole("link", { name: /Log in from a new tab/ }),
      ).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      expect(note()).toHaveValue(written);
    },
  );
});

const signedOut = () =>
  vi.spyOn(nextAuth, "useSession").mockReturnValue({
    data: null,
    status: "unauthenticated",
    update: vi.fn(),
  });

describe("/contribute (AC28)", () => {
  async function fill() {
    render(<ContributePage />);
    await userEvent.type(screen.getByLabelText("Topic Wikidata QID"), "Q146");
    await userEvent.type(screen.getByLabelText("Video URL"), LINK);
    await userEvent.type(screen.getByLabelText(/Context note/), "A note.");
  }
  const send = () =>
    userEvent.click(screen.getByRole("button", { name: "Add clip" }));

  it("offers a login from a new tab, and keeps everything typed", async () => {
    store.upsertTopic.mockRejectedValue({ digest: "AUTH_REQUIRED" });
    await fill();
    await send();
    const link = await screen.findByRole("link", {
      name: /Log in from a new tab/,
    });
    expect(link.closest('[role="status"]')).toHaveFocus();
    expect(screen.getByLabelText(/Context note/)).toHaveValue("A note.");
    expect(screen.queryByText(/please try again/)).toBeNull();
  });

  it("says the write limit calmly", async () => {
    store.addClip.mockRejectedValue({ digest: "RATE_LIMITED" });
    await fill();
    await send();
    const [calm] = await screen.findAllByText(/a bit too fast/);
    expect(calm.className).not.toMatch(/accred|danger/);
    expect(screen.getByRole("button", { name: "Add clip" })).toHaveFocus();
  });

  it("keeps a form that holds a note when the login runs out on its own, without taking the cursor", async () => {
    const { rerender } = render(<ContributePage />);
    await userEvent.type(screen.getByLabelText(/Context note/), "A note.");
    signedOut();
    rerender(<ContributePage />);
    expect(screen.getByLabelText(/Context note/)).toHaveValue("A note.");
    expect(screen.getByLabelText(/Context note/)).toHaveFocus();
    expect(
      screen.getByRole("link", { name: /Log in from a new tab/ }),
    ).toBeInTheDocument();
  });

  it("stays a form when that note is then cleared", async () => {
    const { rerender } = render(<ContributePage />);
    await userEvent.type(screen.getByLabelText(/Context note/), "A note.");
    signedOut();
    rerender(<ContributePage />);
    await userEvent.clear(screen.getByLabelText(/Context note/));
    expect(screen.getByLabelText(/Context note/)).toHaveFocus();
  });

  it("shows a signed-out reader the login panel when there is no note to keep", () => {
    signedOut();
    render(<ContributePage />);
    expect(screen.queryByLabelText(/Context note/)).toBeNull();
    expect(
      within(screen.getByRole("main")).getByRole("button", {
        name: /Log in with Wikipedia/,
      }),
    ).toBeInTheDocument();
  });
});

describe("What was typed on /contribute stays (AC38)", () => {
  const note = () => screen.getByLabelText<HTMLInputElement>(/Context note/);
  const video = () => screen.getByLabelText<HTMLInputElement>("Video URL");
  const signedInAs = (contributorId: number) =>
    vi.spyOn(nextAuth, "useSession").mockReturnValue({
      data: { user: { contributorId, username: "Someone" } },
      status: "authenticated",
      update: vi.fn(),
    } as unknown as ReturnType<typeof nextAuth.useSession>);
  /** Goes to the page, or back to it. */
  function visit(address = "/contribute") {
    cleanup();
    window.history.replaceState(null, "", address);
    return render(<ContributePage />);
  }
  async function write() {
    await userEvent.type(video(), LINK);
    await userEvent.selectOptions(screen.getByLabelText("Stance"), "opinion");
    await userEvent.type(note(), "Half a sentence");
  }
  beforeEach(() => void visit());

  it("after a trip to another page and back, whole", async () => {
    await write();
    visit();
    expect(note()).toHaveValue("Half a sentence");
    expect(video()).toHaveValue(LINK);
    expect(screen.getByLabelText("Stance")).toHaveValue("opinion");
  });

  it("until it has been saved", async () => {
    const { rerender } = visit();
    await userEvent.type(screen.getByLabelText("Topic Wikidata QID"), "Q146");
    await write();
    await userEvent.click(screen.getByRole("button", { name: "Add clip" }));
    await screen.findByRole("button", { name: "Add another" });
    // The login runs out and is renewed while the page says that the clip was added.
    signedOut();
    rerender(<ContributePage />);
    signedInAs(1);
    rerender(<ContributePage />);
    expect(sessionStorage).toHaveLength(0);
    visit();
    expect(note()).toHaveValue("");
    expect(video()).toHaveValue("");
  });

  it("with or without a note, until nothing is left of it", async () => {
    await write();
    await userEvent.clear(note());
    visit();
    expect(video()).toHaveValue(LINK);
    await userEvent.clear(video());
    expect(sessionStorage).toHaveLength(1);
    await userEvent.selectOptions(screen.getByLabelText("Stance"), "explainer");
    expect(sessionStorage).toHaveLength(0);
  });

  it("but a topic that the address fills in wasn't typed", () => {
    visit("/contribute?qid=Q42");
    expect(screen.getByLabelText("Topic Wikidata QID")).toHaveValue("Q42");
    expect(sessionStorage).toHaveLength(0);
  });

  it("for the person who typed it, and the topic it was typed for", async () => {
    await write();
    visit("/contribute?qid=Q42");
    expect(note()).toHaveValue("");
    expect(screen.getByLabelText("Topic Wikidata QID")).toHaveValue("Q42");
    signedInAs(2);
    visit();
    expect(note()).toHaveValue("");
    signedInAs(1);
    visit();
    expect(note()).toHaveValue("Half a sentence");
  });

  it("without getting in the way when the browser keeps nothing", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    visit();
    await write();
    expect(note()).toHaveValue("Half a sentence");
  });
});
