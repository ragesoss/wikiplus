import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as nextAuth from "next-auth/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthControl } from "@/components/auth/AuthControl";
import { LoginFailed } from "@/components/auth/LoginFailed";
import { LoginPromptDialog } from "@/components/auth/LoginPrompt";
import { AppMessage } from "@/components/chrome/AppMessage";
import {
  StatusMessage,
  tellApp,
  useStatusMessage,
} from "@/components/topic/StatusMessage";
import { LOGIN_FAILED_COOKIE } from "@/lib/auth/login-failure";

// What a reader is told when a login didn't work (docs/specs/ux-joy-pass.md AC42).

const CANCELLED = "Login cancelled. You can try again whenever you're ready.";
const BROKEN = "Couldn't sign in just now — please try again.";

let page = "/topic/Cat/";
vi.mock("next/navigation", () => ({
  usePathname: () => page,
  useRouter: () => ({ push: vi.fn() }),
}));

const session = (status: "loading" | "unauthenticated" | "authenticated") =>
  vi.spyOn(nextAuth, "useSession").mockReturnValue({
    data:
      status === "authenticated"
        ? { user: { contributorId: 1, username: "Ada" }, expires: "" }
        : null,
    status,
    update: vi.fn(),
  } as unknown as ReturnType<typeof nextAuth.useSession>);

const leaveWord = (word: string) =>
  (document.cookie = `${LOGIN_FAILED_COOKIE}=${word}; Path=/`);
const said = () => screen.queryByRole("region", { name: "Status message" });

/** A page with a status message of its own, like a topic. */
function PageWithItsOwn() {
  const { message, close } = useStatusMessage();
  return (
    <StatusMessage message={message} onClose={close} onFocusLost={() => {}} />
  );
}
const app = (page = <main>A page</main>) => (
  <>
    {page}
    <LoginFailed />
    <AppMessage />
  </>
);

beforeEach(() => {
  page = "/topic/Cat/";
  session("unauthenticated");
});
afterEach(() => {
  document.cookie = `${LOGIN_FAILED_COOKIE}=; Path=/; Max-Age=0`;
});

describe("back from a login that didn't work (AC42)", () => {
  it.each([
    ["cancelled", "notice", `Notice: ${CANCELLED}`],
    ["provider", "problem", `Problem: ${BROKEN}`],
  ])(
    "says so on a page without a status message of its own: %s",
    async (word, kind, text) => {
      leaveWord(word);
      render(app());
      expect(said()).toHaveAttribute("data-kind", kind);
      expect(screen.getByRole("status")).toHaveTextContent(text);
      // Told once: not on a reload, and not in another tab.
      expect(document.cookie).not.toContain(LOGIN_FAILED_COOKIE);

      await userEvent.click(
        screen.getByRole("button", { name: "Dismiss message" }),
      );
      expect(said()).toBeNull();
    },
  );

  it("says so in the page's own status message where there is one", () => {
    leaveWord("cancelled");
    render(app(<PageWithItsOwn />));
    expect(
      screen.getAllByRole("region", { name: "Status message" }),
    ).toHaveLength(1);
    expect(said()).toHaveTextContent(CANCELLED);
  });

  it("says nothing on an ordinary visit, or when the word is not one of ours", () => {
    render(app()).unmount();
    expect(said()).toBeNull();
    leaveWord("hello");
    render(app());
    expect(said()).toBeNull();
  });

  it("says nothing to a reader who turns out to be logged in", () => {
    leaveWord("provider");
    session("loading");
    const { rerender } = render(app());
    expect(said()).toBeNull();
    session("authenticated");
    rerender(app());
    expect(said()).toBeNull();
    // Nor after logging out.
    expect(document.cookie).not.toContain(LOGIN_FAILED_COOKIE);
  });

  it("waits until it is known whether the reader is logged in", () => {
    leaveWord("provider");
    session("loading");
    const { rerender } = render(app());
    session("unauthenticated");
    rerender(app());
    expect(said()).toHaveTextContent(BROKEN);
  });

  it("is no news on the next page, unlike a lost note", () => {
    act(() => void tellApp({ kind: "problem", text: "Your note is lost." }));
    leaveWord("cancelled");
    const { rerender } = render(app());
    expect(said()).toHaveTextContent(CANCELLED);
    page = "/recent/";
    rerender(app());
    expect(said()).toHaveTextContent("Your note is lost.");
    page = "/topic/Cat/";
    rerender(app());
    expect(said()).toHaveTextContent("Your note is lost.");
  });

  it("goes when the reader logs in from another tab", () => {
    leaveWord("cancelled");
    const { rerender } = render(app());
    session("authenticated");
    rerender(app());
    expect(said()).toBeNull();
  });
});

describe("a request for Wikipedia's page that doesn't get through (AC42)", () => {
  const signIn = () => vi.spyOn(nextAuth, "signIn");
  const logInButton = () =>
    screen.getByRole("button", { name: "Log in with Wikipedia" });

  it("is told in the status message for the header's button, which keeps the focus", async () => {
    signIn().mockRejectedValue(new TypeError("Failed to fetch"));
    render(app(<AuthControl variant="home" />));
    logInButton().focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(said()).toHaveTextContent(BROKEN));
    expect(logInButton()).toBeEnabled();
    expect(logInButton()).toHaveFocus();
  });

  it("doesn't take the focus from where the reader has gone meanwhile", async () => {
    let fail!: (reason: unknown) => void;
    signIn().mockReturnValue(
      new Promise((_, reject) => (fail = reject)) as ReturnType<
        typeof nextAuth.signIn
      >,
    );
    render(
      app(
        <>
          <AuthControl variant="home" />
          <input aria-label="Search" />
        </>,
      ),
    );
    await userEvent.click(logInButton());
    screen.getByLabelText("Search").focus();
    await act(async () => fail(new TypeError("Failed to fetch")));
    expect(said()).toHaveTextContent(BROKEN);
    expect(screen.getByLabelText("Search")).toHaveFocus();
  });

  it("is told once more when it happens again, and only once", async () => {
    signIn().mockRejectedValue(new TypeError("Failed to fetch"));
    render(app(<AuthControl variant="home" />));
    for (let i = 0; i < 2; i++) {
      await userEvent.click(logInButton());
      await waitFor(() => expect(logInButton()).toBeEnabled());
    }
    expect(said()).toHaveTextContent(BROKEN);
    await userEvent.click(
      screen.getByRole("button", { name: "Dismiss message" }),
    );
    expect(said()).toBeNull();
  });

  it("is told in the window whose button was pressed, and not in the page as well", async () => {
    signIn().mockRejectedValue(new TypeError("Failed to fetch"));
    render(
      app(
        <LoginPromptDialog title="Log in" body="First." onClose={() => {}} />,
      ),
    );
    await userEvent.click(logInButton());
    expect(await screen.findByText(BROKEN)).toBe(
      within(screen.getByRole("dialog")).getByRole("status"),
    );
    expect(said()).toBeNull();
    expect(logInButton()).toHaveFocus();
  });

  it("doesn't take the reader to the browser's error page when there is no connection", async () => {
    const request = signIn();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(app(<AuthControl variant="home" />));
    fireEvent.click(logInButton());
    await waitFor(() => expect(said()).toHaveTextContent(BROKEN));
    expect(request).not.toHaveBeenCalled();
  });
});

describe("a page that brings a status message of its own when it has loaded", () => {
  /** Like a profile: it has one only once it knows whom it is about. */
  function Loading({ done }: { done: boolean }) {
    return done ? <PageWithItsOwn /> : <main>Loading…</main>;
  }

  it("takes over the message, and the focus if it was on ✕", async () => {
    act(() => void tellApp({ kind: "problem", text: "Your note is lost." }));
    const { rerender } = render(app(<Loading done={false} />));
    act(() => screen.getByRole("button", { name: "Dismiss message" }).focus());
    rerender(app(<Loading done />));
    const close = screen.getByRole("button", { name: "Dismiss message" });
    await waitFor(() => expect(close).toHaveFocus());
    expect(said()).toHaveTextContent("Your note is lost.");
  });

  it("leaves the focus where it is otherwise", async () => {
    act(() => void tellApp({ kind: "problem", text: "Your note is lost." }));
    const field = <input aria-label="Search" />;
    const { rerender } = render(
      app(
        <>
          {field}
          <Loading done={false} />
        </>,
      ),
    );
    screen.getByLabelText("Search").focus();
    rerender(
      app(
        <>
          {field}
          <Loading done />
        </>,
      ),
    );
    await act(async () => {});
    expect(screen.getByLabelText("Search")).toHaveFocus();
  });
});
