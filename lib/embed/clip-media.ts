import type { Clip } from "@/lib/data/types";
import { parseVideoUrl } from "./facade";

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

/** The address, if it is an https one on one of these domains. */
function onDomain(
  address: string | undefined,
  domains: string[],
): string | undefined {
  if (!address) return undefined;
  try {
    const { protocol, hostname } = new URL(address);
    const known = domains.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
    );
    return protocol === "https:" && known ? address : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A clip's addresses and credit, as far as they can be trusted. Null when the link doesn't lead to a video
 * on the clip's platform.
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
    watchUrl: video.canonicalUrl ?? watchUrl,
    embedUrl: video.embedUrl,
    thumbnailUrl: video.thumbnailUrl ?? onDomain(thumbnailUrl, TIKTOK_PICTURES),
    creator: {
      handle: creator.handle,
      name: creator.name,
      platform,
      url: onDomain(creator.url, [`${platform}.com`]),
    },
  };
}
