// Client-safe detection of the rejections a gated Server Action raises by design: there is no valid login
// (`AuthRequiredError`, lib/auth/require-session.ts), too many writes in a short time (`RateLimitedError`,
// lib/auth/rate-limit.ts), and a new topic without a Wikipedia article (`NoArticleError`,
// lib/server/wikipedia.ts). This module is SAFE to import on the client: it imports no server-only code
// and only inspects a caught error.
//
// `digest` is what the browser goes by. In a production build Next.js sends the browser none of a Server
// Action error's `name`, `code`, or `message`; it does send `digest`, and it keeps the one an error
// already has. So each of these errors carries its marker as its digest. The other fields arrive only
// in development and in tests, where they do just as well. An error class the browser must recognize
// needs a digest of its own, or production readers get the generic failure text instead.
//
// The client-side gate (`useRequireLogin`) stops a signed-out reader before the write. These detectors
// serve what gets past it.

/** The marker `AuthRequiredError` carries as its `digest` and `code`, and in its message. */
export const AUTH_REQUIRED_MARKER = "AUTH_REQUIRED";

/** The marker `RateLimitedError` carries as its `digest` and `code`, and in its message. */
export const RATE_LIMITED_MARKER = "RATE_LIMITED";

/** The marker `NoArticleError` carries as its `digest` and `code`, and in its message. */
export const NO_ARTICLE_MARKER = "NO_ARTICLE";

/** No valid login: offer the login prompt, not "please try again", which can't work. */
export function isAuthRequired(err: unknown): boolean {
  return carries(err, "AuthRequiredError", AUTH_REQUIRED_MARKER);
}

/**
 * The per-identity write limit (issue #57 / D5a, design §2/§4): show the calm "too fast" notice. The
 * user IS signed in, so it is not the login prompt; nothing is broken, so it is not a failure (AC3).
 */
export function isRateLimited(err: unknown): boolean {
  return carries(err, "RateLimitedError", RATE_LIMITED_MARKER);
}

/** Wikipedia has no such article for the topic: say so, because trying again can't work either. */
export function isNoArticle(err: unknown): boolean {
  return carries(err, "NoArticleError", NO_ARTICLE_MARKER);
}

// Next.js can append its own error code to a digest, so the marker is looked for inside it.
function carries(err: unknown, name: string, marker: string): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as {
    name?: unknown;
    code?: unknown;
    digest?: unknown;
    message?: unknown;
  };
  return (
    e.name === name ||
    e.code === marker ||
    [e.digest, e.message].some(
      (text) => typeof text === "string" && text.includes(marker),
    )
  );
}
