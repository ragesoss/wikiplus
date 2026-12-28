import { encode } from "@auth/core/jwt";
import type { Page } from "@playwright/test";
import { E2E_AUTH_SECRET, E2E_SESSION_COOKIE, E2E_USER_ENV } from "./db-server";

// Test sign-in helper (issue #47). As of issue C the contribute entry points (Add / Curate /
// Dismiss) are AUTH-GATED: a logged-out click opens the LoginPromptDialog instead of the real
// modal / a real dismiss (useRequireLogin + lib/auth/config.ts). So the AC18/AC19 tests, which
// assert the REAL Add modal, the REAL Curate modal, and a REAL dismiss-decrement, must run
// SIGNED IN — otherwise they would only ever see the login gate.
//
// We establish that precondition WITHOUT real Wikimedia OAuth (out of scope; offline sandbox) by
// minting the exact session cookie the running server already trusts: Auth.js v5 JWT sessions are
// a JWE signed with AUTH_SECRET, salted by the cookie name. `@auth/core/jwt`'s own `encode` (the
// app's dependency) produces it, so this couples to the project's installed Auth.js, not a guessed
// format. The token's `contributorId` points at the real e2e contributor row seeded in
// e2e/db-server.ts (the write boundary attributes to it). This is a test PRECONDITION, not net-new
// auth coverage — it exercises no OAuth flow.

interface E2EUser {
  contributorId: number;
  handle: string;
}

function readUser(): E2EUser {
  // Published to the env by startE2EDatabase() (globalSetup) after the seed, and inherited by this
  // worker process — per-run isolated, no shared file (#182).
  const raw = process.env[E2E_USER_ENV];
  if (!raw) {
    throw new Error(
      `e2e: ${E2E_USER_ENV} is not set — globalSetup must seed the contributor before signIn()`
    );
  }
  return JSON.parse(raw) as E2EUser;
}

/**
 * Mint a valid Auth.js session JWT for the seeded e2e contributor. 30-day expiry (Auth.js's
 * default) keeps it valid for the whole run.
 */
async function mintSessionToken(username?: string, id?: number): Promise<string> {
  const user = readUser();
  const contributorId = id ?? user.contributorId;
  const handle = username ?? user.handle;
  return encode({
    salt: E2E_SESSION_COOKIE,
    secret: E2E_AUTH_SECRET,
    token: {
      // The fields lib/auth/config.ts's `session` callback reads off the JWT (contributorId /
      // username / isModerator), plus a stable subject + display name.
      name: handle,
      sub: `e2e:${contributorId}`,
      contributorId,
      username: handle,
      isModerator: false,
    },
  });
}

/**
 * Sign the page's browser context in as the seeded e2e contributor by setting the session cookie
 * on the test origin. Call once per test (e.g. in a `beforeEach`) BEFORE `page.goto`. After this,
 * `useSession()` resolves to "authenticated" and the gated contribute actions run for real.
 * `username` is what the header shows, for a test of the header; the account stays the seeded one, unless
 * `contributorId` names another.
 */
export async function signIn(
  page: Page,
  baseURL?: string,
  username?: string,
  contributorId?: number
): Promise<void> {
  const token = await mintSessionToken(username, contributorId);
  // Tests always pass `baseURL` (Playwright `use.baseURL`); the fallback only matters off-harness.
  // Cookies are domain-scoped (not port-specific), so the port here is immaterial to the cookie, but
  // derive it from the per-run env for coherence with the dynamic ports (#182).
  const origin = new URL(baseURL ?? `http://localhost:${process.env.E2E_PORT || 4321}`);
  await page.context().addCookies([
    {
      name: E2E_SESSION_COOKIE,
      value: token,
      domain: origin.hostname,
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}
