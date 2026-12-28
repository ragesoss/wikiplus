// A login that doesn't work ends on the page it was started from (docs/TOPIC_PAGE_DESIGN.md, "When a login doesn't
// work"). Auth.js sends the reader to LOGIN_FAILED_PATH (`pages` in lib/auth/config.ts). That route sends them on to
// their page and leaves word in a cookie, and `LoginFailed` (components/auth) reads it there.

export const LOGIN_FAILED_PATH = "/login-failed/";

/** Holds one word for a minute. Not `HttpOnly`, because the page reads it. */
export const LOGIN_FAILED_COOKIE = "wikiplus-login-failed";

/** The two cases a reader can tell apart. Each is the name of its words in `AUTH_COPY.errors`. */
export type LoginFailure = "cancelled" | "provider";

/** What Auth.js's error code means to the reader. This one says that Wikipedia sent them back with a no. */
export const failureFrom = (code: string): LoginFailure =>
  code === "OAuthCallbackError" ? "cancelled" : "provider";

/**
 * The path to send a reader back to, from the address of the page they were on. Only its path counts, so it
 * can't lead to another site. An address that isn't a page of ours gives the home page.
 */
export function pageToReturnTo(address: string | null | undefined): string {
  if (!address) return "/";
  try {
    const { pathname, search } = new URL(address, "http://any.host");
    // An API route is no page, and the route that asks would only be asked again.
    if (/^\/+(api|login-failed)(\/|$)/i.test(decodeURIComponent(pathname)))
      return "/";
    // Two slashes at the start would name another host.
    return `/${pathname.replace(/^\/+/, "")}${search}`;
  } catch {
    return "/";
  }
}
