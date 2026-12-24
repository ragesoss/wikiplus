import type { Platform } from "@/lib/data/types";

// Parse a pasted video URL into the minimal metadata we store ourselves, so the
// click-to-load facade can build a thumbnail + embed without a server-side
// oEmbed call. Embed by reference, never host.

/** What each platform is called on the site. */
export const PLATFORM_LABEL: Record<Platform, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  other: "Link",
};

export interface ParsedVideo {
  platform: Platform;
  videoId: string;
  embedUrl: string;
  thumbnailUrl?: string;
  /**
   * The canonical creator handle carried in the URL, when the platform's share URL exposes one.
   * TikTok share URLs embed the real `@handle` (`tiktok.com/@junglygarden/video/…`), which is a
   * strictly-better display label than the author-name derivation (CURATION §5.5 / C10, D1). An
   * in-memory parse field only — not persisted shape. Absent for YouTube/Instagram share forms,
   * which carry no clean handle.
   */
  creatorHandle?: string;
  /**
   * A canonical, tracking-free watch URL, when the platform's share links carry noise (Instagram's
   * `?igsh=` / username-prefixed forms). The add flow stores this as `watchUrl` in place of the
   * pasted link. Absent when the pasted link is already the watch URL we keep.
   */
  canonicalUrl?: string;
}

/** A link the way it was typed or pasted, made whole. Some apps copy one without its `https://`. */
export function fullLink(raw: string): string {
  const link = raw.trim();
  return !link || /^[a-z][a-z\d+.-]*:\/\//i.test(link) ? link : `https://${link}`;
}

export function parseVideoUrl(raw: string): ParsedVideo | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  // The link becomes the address of a "watch it there" link, so it has to be a web page.
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^www\./, "");

  // YouTube
  if (host === "youtu.be") {
    const id = url.pathname.split("/")[1];
    if (id) return youtube(id);
  }
  if (host === "youtube.com" || host === "m.youtube.com") {
    if (url.pathname === "/watch") {
      const id = url.searchParams.get("v");
      if (id) return youtube(id);
    }
    const other = url.pathname.match(/^\/(?:shorts|live)\/([^/]+)/);
    if (other) return youtube(other[1]);
  }

  // TikTok
  if (host === "tiktok.com") {
    const m = url.pathname.match(/^\/(?:@[^/]*\/)?video\/(\d+)/);
    if (m) {
      // The canonical `@handle` segment of the share URL (D1) — the real platform handle, used in
      // precedence over the author-name derivation for the resolved credit (C10).
      const handleMatch = url.pathname.match(/^\/@([^/]+)/);
      const creatorHandle = handleMatch ? `@${handleMatch[1]}` : undefined;
      return {
        platform: "tiktok",
        videoId: m[1],
        embedUrl: `https://www.tiktok.com/embed/v2/${m[1]}`,
        creatorHandle,
      };
    }
  }

  // Instagram (Reels + posts). Share links arrive as `/reel/<code>`, `/reels/<code>`, `/p/<code>`,
  // `/tv/<code>`, or username-prefixed `/<user>/reel/<code>`, usually with a `?igsh=` tracking query.
  // The shortcode is validated to Instagram's alphabet so nothing untrusted reaches the iframe `src`.
  // What follows `/share/reel/` is not one (`isShortShareLink`).
  if (
    (host === "instagram.com" || host === "m.instagram.com") &&
    !isShortShareLink(raw)
  ) {
    const m = url.pathname.match(
      /^\/(?:[A-Za-z0-9._]+\/)?(reels?|p|tv)\/([A-Za-z0-9_-]+)\/?$/
    );
    if (m) {
      const kind = m[1] === "reel" || m[1] === "reels" ? "reel" : "p";
      const canonical = `https://www.instagram.com/${kind}/${m[2]}/`;
      return {
        platform: "instagram",
        videoId: m[2],
        embedUrl: `${canonical}embed/`,
        thumbnailUrl: instagramThumbnailPath(m[2]),
        canonicalUrl: canonical,
      };
    }
  }

  return null;
}

/**
 * A share link that leads to its video only through a redirect, so it doesn't say which video that is:
 * what TikTok's "Copy link" gives on a phone, and some of Instagram's.
 */
export function isShortShareLink(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  const host = url.hostname.replace(/^(www|m)\./, "");
  return (
    host === "vm.tiktok.com" ||
    host === "vt.tiktok.com" ||
    (host === "tiktok.com" && url.pathname.startsWith("/t/")) ||
    (host === "instagram.com" && url.pathname.startsWith("/share/"))
  );
}

/** Why a link that `parseVideoUrl` can't read can't be used, and what to do about it. */
export function linkProblem(raw: string): string {
  return isShortShareLink(raw)
    ? "This is a short share link, and we can't tell which video it leads to. Paste it into your browser's address bar, then copy the full address that appears."
    : "Unrecognized link — paste a YouTube, TikTok, or Instagram Reels URL.";
}

/**
 * The stable wiki+ thumbnail path for an Instagram shortcode. Instagram's own thumbnail URLs are
 * signed and expire within days, so clips store this path instead; the route
 * (app/api/thumb/instagram/[code]/route.ts) redirects the browser to the current image on
 * Instagram's CDN — referenced, never hosted. The caller has already validated `code`.
 */
export function instagramThumbnailPath(code: string): string {
  return `${process.env.NEXT_PUBLIC_BASE_PATH || ""}/api/thumb/instagram/${code}`;
}

/** Only YouTube's own alphabet, so nothing else reaches the player's or the picture's address. */
function youtube(id: string): ParsedVideo | null {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return null;
  return {
    platform: "youtube",
    videoId: id,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  };
}
