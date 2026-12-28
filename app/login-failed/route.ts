import { NextResponse, type NextRequest } from "next/server";
import {
  failureFrom,
  LOGIN_FAILED_COOKIE,
  pageToReturnTo,
} from "@/lib/auth/login-failure";

/** Where Auth.js keeps the page a login was started from. The first name is the one it uses over HTTPS. */
const START_COOKIES = ["__Secure-authjs.callback-url", "authjs.callback-url"];

/** The page a login was started from. */
function startOf({ headers, cookies }: NextRequest) {
  // A login that fails before Wikipedia comes straight from its page, which Auth.js may not have kept yet.
  // On the way back from Wikipedia, browsers leave the path out here. That looks like the home page, which has
  // none, so for that one they also have to say that the reader never left the site.
  const referer = headers.get("referer");
  const [, , host, path] = referer?.split("/") ?? [];
  const straight = path || headers.get("sec-fetch-site") === "same-origin";
  if (straight && host === headers.get("host")) return referer;
  return START_COOKIES.map((name) => cookies.get(name)?.value).find(Boolean);
}

/** After a login that didn't work: back to the page it was started from, which says so (`LoginFailed`). */
export function GET(request: NextRequest) {
  const response = new NextResponse(null, {
    status: 302,
    headers: {
      Location: pageToReturnTo(startOf(request)),
      "Cache-Control": "no-store",
    },
  });
  const code = request.nextUrl.searchParams.get("error");
  if (code) {
    response.cookies.set(LOGIN_FAILED_COOKIE, failureFrom(code), {
      path: "/",
      maxAge: 60,
      sameSite: "lax",
    });
  }
  return response;
}
