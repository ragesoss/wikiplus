import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as nextAuth from "next-auth/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Finding your way (docs/specs/ux-joy-pass.md), where the other suites leave it open: the account menu
// (AC3), and the name of a page that doesn't exist, which must not flash on the way to a topic (AC1).

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/app/topic/TopicView", () => ({ TopicView: () => <p>the topic page</p> }));

import NotFound from "@/app/not-found";
import { AuthControl } from "@/components/auth/AuthControl";

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
  document.title = "Wiki+plus: Wikipedia, plus video";
});

describe("The account menu (AC3)", () => {
  const openMenu = async () => {
    render(<AuthControl variant="home" />);
    await userEvent.click(screen.getByRole("button", { name: /TestCurator/ }));
    return screen.findByRole("menu");
  };

  it("names every place in words, the reader's own first", async () => {
    const items = within(await openMenu()).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "My curations",
      "My watchlist",
      "Recent curations",
      "About your data",
      "Sign out",
    ]);
  });

  it.each([
    ["My curations", "/contributor/TestCurator"],
    ["My watchlist", "/watchlist"],
    ["Recent curations", "/recent"],
    ["About your data", "/about/data"],
  ])("%s goes to %s", async (name, target) => {
    await userEvent.click(within(await openMenu()).getByRole("menuitem", { name }));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push.mock.calls[0][0].replace(/\/$/, "")).toBe(target);
  });

  it("signs out to the home page", async () => {
    const signOut = vi
      .spyOn(nextAuth, "signOut")
      .mockResolvedValue({ url: "#home" });
    await userEvent.click(within(await openMenu()).getByRole("menuitem", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/", redirect: false });
    await waitFor(() => expect(window.location.hash).toBe("#home"));
    window.location.hash = "";
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("A page that doesn't exist (AC1)", () => {
  const visit = async (path: string) => {
    window.history.replaceState(null, "", path);
    render(<NotFound />);
    await act(async () => {});
  };

  it("says so in the tab", async () => {
    await visit("/no/such/page");
    expect(document.title).toBe("Page not found - Wiki+plus");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("never says so about an address that is on its way to a topic", async () => {
    await visit("/San_Francisco");
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace.mock.calls[0][0]).toMatch(/^\/topic\/San_Francisco\/?$/);
    expect(document.title).toBe("Wiki+plus: Wikipedia, plus video");
    expect(screen.queryByText("the topic page")).toBeNull();
  });
});
