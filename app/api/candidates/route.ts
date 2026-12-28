import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth/config";
import { SearchesUsedUpError } from "@/lib/candidates/types";
import { youtubeSource } from "@/lib/candidates/youtube";
import { videosFor } from "@/lib/server/youtube";

// GET /api/candidates?title=<article title>: the videos YouTube finds for an article, for its topic page
// (lib/candidates/youtube.ts). 503 means that the searches are used up for now.
export const dynamic = "force-dynamic";

/** The longest title Wikipedia allows. */
const MAX_TITLE_BYTES = 255;
const CONTROL_CHARACTER = /\p{Cc}/u;
/**
 * How crawlers name themselves in the User-Agent. Next.js's own list (`userAgent().isBot`) misses many, and it has
 * names that apps for people use. A CUBOT is a phone.
 */
const ROBOT =
  /(?<!cu)bot|crawl|spider|preview|lighthouse|compatible;|https?:/i;

export async function GET(request: NextRequest): Promise<Response> {
  if (!youtubeSource.isEnabled()) return new Response(null, { status: 404 });
  const title = request.nextUrl.searchParams.get("title")?.trim();
  if (
    !title ||
    CONTROL_CHARACTER.test(title) ||
    Buffer.byteLength(title) > MAX_TITLE_BYTES
  )
    return new Response(null, { status: 400 });
  const session = await auth();
  try {
    const videos = await videosFor(title, {
      robot: ROBOT.test(request.headers.get("user-agent") ?? ""),
      contributor: Boolean(session?.user?.contributorId),
    });
    return Response.json(videos);
  } catch (error) {
    if (!(error instanceof SearchesUsedUpError)) throw error;
    return new Response(null, { status: 503 });
  }
}
