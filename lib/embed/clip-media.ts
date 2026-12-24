import type { Clip, Platform } from "@/lib/data/types";
import { parseVideoUrl, PLATFORM_LABEL } from "./facade";

// What a saved clip plays, shows, and links to (docs/ARCHITECTURE.md, "Persistence").
//
// Every reader's browser loads a clip's picture with the page, frames its player on a click, and offers its
// credit link. Anyone can send a Server Action any value, so the server doesn't take those addresses as
// given: the link says which video it is, and everything else follows from it or has to be the platform's own.

/**
 * Where TikTok serves its pictures from: a domain per region, and its links don't give the picture. One from
 * a domain that is missing here is left out, and the card shows its color fallback. Then add the domain.
 */
const TIKTOK_PICTURES = [
  "tiktokcdn.com",
  "tiktokcdn-us.com",
  "tiktokcdn-eu.com",
  "muscdn.com",
];

/**
 * A creator's own page on each platform. The rest of a platform's site isn't good enough for a credit: each
 * of them has an address that sends people on to any other site (`youtube.com/redirect?q=…`).
 */
const CREATOR_PAGE: Partial<Record<Platform, RegExp>> = {
  youtube: /^(www\.|m\.)?youtube\.com\/(@[^/]+|(channel|c|user)\/[^/]+)\/?$/,
  tiktok: /^(www\.|m\.)?tiktok\.com\/@[^/]+\/?$/,
  instagram: /^(www\.|m\.)?instagram\.com\/[\w.]+\/?$/,
};

function parse(address: string | undefined): URL | null {
  try {
    return new URL(address ?? "");
  } catch {
    return null;
  }
}

function picture(address: string | undefined): string | undefined {
  const url = parse(address);
  const known = TIKTOK_PICTURES.some(
    (domain) =>
      url?.hostname === domain || url?.hostname.endsWith(`.${domain}`),
  );
  return url?.protocol === "https:" && known ? address : undefined;
}

function creatorPage(
  address: string | undefined,
  platform: Platform,
): string | undefined {
  const url = parse(address);
  const page = url && url.hostname + url.pathname;
  return page && CREATOR_PAGE[platform]?.test(page)
    ? `https://${page}`
    : undefined;
}

/** The same page over https, and without a user name in front of the site's own. */
function overHttps(address: string): string {
  const { hostname, pathname, search, hash } = new URL(address);
  return `https://${hostname}${pathname}${search}${hash}`;
}

/**
 * A clip's addresses, its platform's name, and its credit, as far as they can be trusted. Null when the link
 * doesn't lead to a video on the clip's platform.
 */
export function trustedMedia({
  platform,
  watchUrl,
  thumbnailUrl,
  creator,
}: Pick<Clip, "platform" | "watchUrl" | "thumbnailUrl" | "creator">) {
  const video = parseVideoUrl(watchUrl);
  if (!video || video.platform !== platform) return null;
  return {
    platformLabel: PLATFORM_LABEL[platform],
    watchUrl: video.canonicalUrl ?? overHttps(watchUrl),
    embedUrl: video.embedUrl,
    thumbnailUrl: video.thumbnailUrl ?? picture(thumbnailUrl),
    creator: {
      handle: creator.handle,
      name: creator.name,
      platform,
      url: creatorPage(creator.url, platform),
    },
  };
}
