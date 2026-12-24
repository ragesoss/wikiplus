// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/login-failed/route";
import { LOGIN_FAILED_COOKIE } from "@/lib/auth/login-failure";

// Where a login that didn't work leads (docs/specs/ux-joy-pass.md AC42): to the page it was started from, and
// never to another site, whatever address the reader's browser has kept or sends.

const SITE = "https://wikiplus.example";
const KEPT = "authjs.callback-url";

/** Sends the browser where Auth.js would, and says where that leads and what word it leaves. */
function comeBack({
  error = "OAuthCallbackError",
  cookies = {},
  headers = {},
}: {
  error?: string | null;
  cookies?: Record<string, string>;
  headers?: Record<string, string>;
}) {
  const url = new URL("/login-failed/", SITE);
  if (error !== null) url.searchParams.set("error", error);
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("; ");
  const response = GET(
    new NextRequest(url, { headers: { host: url.host, ...headers, cookie } }),
  );
  expect(response.status).toBe(302);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return {
    to: response.headers.get("location"),
    word: response.cookies.get(LOGIN_FAILED_COOKIE)?.value,
    cookie: response.headers.get("set-cookie"),
  };
}

describe("the way back from a login that didn't work (AC42)", () => {
  it.each([
    ["a topic", `${SITE}/topic/Photosynthesis/`, "/topic/Photosynthesis/"],
    [
      "a topic with other letters in its name",
      `${SITE}/topic/%C3%89tude%2FX/`,
      "/topic/%C3%89tude%2FX/",
    ],
    [
      "a form that is filled in from its address",
      `${SITE}/contribute/?qid=Q146&x=a%26b`,
      "/contribute/?qid=Q146&x=a%26b",
    ],
    ["the home page", SITE, "/"],
  ])("leads to the page it was started from: %s", (_, address, path) => {
    expect(comeBack({ cookies: { [KEPT]: address } }).to).toBe(path);
    expect(comeBack({ cookies: { [`__Secure-${KEPT}`]: address } }).to).toBe(
      path,
    );
  });

  it.each([
    ["another site", "https://evil.example/steal?x=1", "/steal?x=1"],
    ["another host after two slashes", "//evil.example/x", "/x"],
    ["the same with backslashes", "\\\\evil.example\\x", "/x"],
    [
      "two slashes in our own path",
      `${SITE}//evil.example/x`,
      "/evil.example/x",
    ],
    ["many of them", `${SITE}////evil.example/`, "/evil.example/"],
    [
      "backslashes in our own path",
      `${SITE}/\\evil.example/`,
      "/evil.example/",
    ],
    [
      "a slash, a dot, and a slash",
      `${SITE}/.//evil.example/`,
      "/evil.example/",
    ],
    ["a script", "javascript:alert(1)", "/alert(1)"],
    ["a new line", `${SITE}/a\r\nSet-Cookie: x=1`, "/aSet-Cookie:%20x=1"],
    ["the route itself", `${SITE}/login-failed/?error=x`, "/"],
    ["the route itself, without its last slash", `${SITE}/login-failed`, "/"],
    ["the route itself, written in codes", `${SITE}/%6Cogin-failed/`, "/"],
    ["a request that is no page", `${SITE}/api/auth/signout`, "/"],
    ["the same by a detour", `${SITE}/topic/../api/auth/signout`, "/"],
    ["codes that mean nothing", `${SITE}/topic/%E0%A4%A/`, "/"],
    ["nothing readable", "http://", "/"],
    ["nothing", "", "/"],
  ])("never leaves the site or goes in circles: %s", (_, address, path) => {
    expect(comeBack({ cookies: { [KEPT]: address } }).to).toBe(path);
    // A header can't hold a new line. The browser would have dropped it.
    const referer = address.replace(/[\r\n]/g, "");
    for (const { to } of [
      comeBack({ cookies: { [KEPT]: address } }),
      comeBack({ headers: { referer } }),
      comeBack({ headers: { referer, host: "evil.example" } }),
    ]) {
      expect(new URL(to!, SITE).origin).toBe(SITE);
      expect(to).toMatch(/^\/(?!\/|\\|api\/|login-failed)/);
    }
  });

  it("leads home when the browser has kept no page", () => {
    expect(comeBack({}).to).toBe("/");
  });

  it("goes by the page the reader comes straight from, when the login never got to Wikipedia", () => {
    const { to } = comeBack({
      error: "undefined",
      cookies: { [KEPT]: `${SITE}/topic/An_earlier_login/` },
      headers: { referer: `${SITE}/topic/Cat/?x=1` },
    });
    expect(to).toBe("/topic/Cat/?x=1");
  });

  it("does so on the home page, too, which looks like any page after a trip through Wikipedia", () => {
    const { to } = comeBack({
      error: "undefined",
      cookies: { [KEPT]: `${SITE}/topic/An_earlier_login/` },
      headers: { referer: `${SITE}/`, "sec-fetch-site": "same-origin" },
    });
    expect(to).toBe("/");
  });

  it.each([
    ["Wikipedia's page", "https://en.wikipedia.org/", "cross-site"],
    [
      "Wikipedia's page, with its path",
      "https://en.wikipedia.org/wiki/Login",
      "cross-site",
    ],
    [
      "our site, cut short on the way through Wikipedia",
      `${SITE}/`,
      "cross-site",
    ],
    ["the same, and is an older one that says no more", `${SITE}/`, ""],
    ["another host, and claims that it is ours", "https://x.y/", "same-origin"],
    ["nothing readable", "x", "none"],
  ])(
    "goes by the page that was kept when the browser names %s",
    (_, referer, site) => {
      const { to } = comeBack({
        cookies: { [KEPT]: `${SITE}/topic/Cat/` },
        headers: { referer, "sec-fetch-site": site },
      });
      expect(to).toBe("/topic/Cat/");
    },
  );

  it.each([
    ["OAuthCallbackError", "cancelled"],
    ["Configuration", "provider"],
    ["AccessDenied", "provider"],
    ["MissingCSRF", "provider"],
    ["undefined", "provider"],
    ["<script>", "provider"],
  ])("leaves word of what happened: %s", (error, word) => {
    const back = comeBack({ error });
    expect(back.word).toBe(word);
    // For the next page only, on the whole site.
    expect(back.cookie).toMatch(/Path=\//);
    expect(back.cookie).toMatch(/Max-Age=60/);
    expect(back.cookie).toMatch(/SameSite=lax/i);
    expect(back.cookie).not.toMatch(/HttpOnly/i);
  });

  it("leaves no word when nothing went wrong", () => {
    expect(comeBack({ error: null })).toMatchObject({ to: "/", cookie: null });
  });
});
