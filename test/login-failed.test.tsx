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
import {
  keepLoginFailed,
  LoginFailed,
  tellLoginFailed,
} from "@/components/auth/LoginFailed";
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

  it("stays when the page corrects its own address, and goes when the reader goes on", () => {
    leaveWord("cancelled");
    page = "/topic/cat/";
    const { rerender } = render(app());
    keepLoginFailed("/topic/Cat/");
    page = "/topic/Cat/";
    rerender(app());
    expect(said()).toHaveTextContent(CANCELLED);
    page = "/recent/";
    rerender(app());
    expect(said()).toBeNull();
  });

  it("is no news later on, at the address that was corrected", async () => {
    page = "/topic/cat/";
    const { rerender } = render(app());
    keepLoginFailed("/topic/Cat/");
    for (page of ["/topic/Cat/", "/recent/"]) rerender(app());
    act(() => tellLoginFailed("provider"));
    expect(said()).toHaveTextContent(BROKEN);
    page = "/topic/Cat/";
    rerender(app());
    expect(said()).toBeNull();
  });

  it("goes when the reader goes on before the corrected address is there", () => {
    leaveWord("cancelled");
    page = "/topic/cat/";
    const { rerender } = render(app());
    keepLoginFailed("/topic/Cat/");
    page = "/recent/";
    rerender(app());
    expect(said()).toBeNull();
  });

  it("knows the corrected address in the browser's spelling", () => {
    leaveWord("cancelled");
    page = "/topic/Sao_Paulo/";
    const { rerender } = render(app());
    keepLoginFailed("/topic/São_Paulo/");
    page = "/topic/S%C3%A3o_Paulo/";
    rerender(app());
    expect(said()).toHaveTextContent(CANCELLED);
  });

  it("isn't told on the next page either, when the reader is quicker than their session", () => {
    leaveWord("cancelled");
    session("loading");
    const { rerender } = render(app());
    page = "/recent/";
    rerender(app());
    session("unauthenticated");
    rerender(app());
    expect(said()).toBeNull();
    expect(document.cookie).not.toContain(LOGIN_FAILED_COOKIE);
  });

  it("goes for good when the reader logs in from another tab", () => {
    leaveWord("cancelled");
    const { rerender } = render(app());
    session("authenticated");
    rerender(app());
    expect(said()).toBeNull();
    // That login has run out.
    session("unauthenticated");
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

  it("stays, too, when the page corrects its address", async () => {
    signIn().mockRejectedValue(new TypeError("Failed to fetch"));
    page = "/topic/cat/";
    const { rerender } = render(app(<AuthControl variant="home" />));
    await userEvent.click(logInButton());
    await waitFor(() => expect(said()).toHaveTextContent(BROKEN));
    keepLoginFailed("/topic/Cat/");
    page = "/topic/Cat/";
    rerender(app(<AuthControl key="anew" variant="home" />));
    expect(said()).toHaveTextContent(BROKEN);
    page = "/recent/";
    rerender(app(<AuthControl variant="home" />));
    expect(said()).toBeNull();
  });

  it("takes the word of an earlier login away, so that the page doesn't say two things", async () => {
    signIn().mockReturnValue(new Promise(() => {}));
    leaveWord("cancelled");
    render(
      app(
        <LoginPromptDialog title="Log in" body="First." onClose={() => {}} />,
      ),
    );
    expect(document.body).toHaveTextContent(CANCELLED);
    await userEvent.click(logInButton());
    expect(document.body).not.toHaveTextContent(CANCELLED);
  });

  it("doesn't take the reader to the browser's error page when there is no connection", async () => {
    const request = signIn();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.spyOn(nextAuth, "getCsrfToken").mockResolvedValue("");
    render(app(<AuthControl variant="home" />));
    fireEvent.click(logInButton());
    await waitFor(() => expect(said()).toHaveTextContent(BROKEN));
    expect(request).not.toHaveBeenCalled();
  });

  it("goes ahead when the browser only thinks that there is no connection", async () => {
    const request = signIn().mockReturnValue(new Promise(() => {}));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(app(<AuthControl variant="home" />));
    fireEvent.click(logInButton());
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(said()).toBeNull();
  });

  it("leaves no cookie behind from finding out whether the browser keeps them", async () => {
    const request = signIn().mockReturnValue(new Promise(() => {}));
    const set = vi.spyOn(document, "cookie", "set");
    render(app(<AuthControl variant="home" />));
    fireEvent.click(logInButton());
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(set).toHaveBeenCalled();
    expect(document.cookie).toBe("");
  });

  it("says so in a browser that keeps no cookies, where every login ends in nothing", async () => {
    const request = signIn();
    // `navigator.cookieEnabled` stays true in Chromium when the reader has blocked them.
    vi.spyOn(document, "cookie", "get").mockReturnValue("");
    render(app(<AuthControl variant="home" />));
    fireEvent.click(logInButton());
    await waitFor(() => expect(said()).toHaveTextContent(BROKEN));
    expect(request).not.toHaveBeenCalled();
  });
});

describe("a logout that doesn't work (AC42)", () => {
  const signOut = (answer: () => Promise<{ url: string }>) =>
    vi.spyOn(nextAuth, "signOut").mockImplementation(answer);
  async function logOut() {
    screen.getByRole("button", { name: "Account: Ada" }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Sign out" }),
    );
  }
  beforeEach(() => void session("authenticated"));

  it.each([
    ["gets lost", async () => Promise.reject(new TypeError("Failed to fetch"))],
    [
      "is refused, because the one before it got lost",
      async () => ({
        url: "https://wikiplus.example/login-failed/?error=MissingCSRF",
      }),
    ],
  ])("says so when the request %s", async (_, answer) => {
    signOut(answer);
    const { rerender } = render(app(<AuthControl variant="home" />));
    await logOut();
    await waitFor(() =>
      expect(said()).toHaveTextContent(
        "Couldn't sign you out just now — please try again.",
      ),
    );
    expect(said()).toHaveAttribute("data-kind", "problem");
    // They have logged out in another tab.
    session("unauthenticated");
    rerender(app(<AuthControl variant="home" />));
    expect(said()).toBeNull();
  });

  it("isn't even tried when the server doesn't answer, because the page would look logged out", async () => {
    const request = signOut(async () => ({ url: "#logged-out" }));
    vi.spyOn(nextAuth, "getCsrfToken").mockResolvedValue("");
    render(app(<AuthControl variant="home" />));
    await logOut();
    expect(await screen.findByText(/^Couldn't sign you out/)).toBeVisible();
    expect(request).not.toHaveBeenCalled();
  });

  it("says it once, however often it happens", async () => {
    const request = signOut(async () => Promise.reject(new TypeError()));
    render(app(<AuthControl variant="home" />));
    for (const times of [1, 2]) {
      await logOut();
      await waitFor(() => expect(request).toHaveBeenCalledTimes(times));
      expect(await screen.findByText(/^Couldn't sign you out/)).toBeVisible();
    }
    await userEvent.click(
      screen.getByRole("button", { name: "Dismiss message" }),
    );
    expect(said()).toBeNull();
  });

  it("goes where the server says when it does work", async () => {
    signOut(async () => ({ url: "#logged-out" }));
    render(app(<AuthControl variant="home" />));
    await logOut();
    await waitFor(() => expect(window.location.hash).toBe("#logged-out"));
    expect(said()).toBeNull();
    window.location.hash = "";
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
