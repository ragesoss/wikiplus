import { BASE_PATH } from "@/lib/wiki/topicRoute";
import {
  SearchesUsedUpError,
  type CandidateSource,
  type RawCandidate,
  type SourceContext,
} from "./types";

// The YouTube candidate source (spec AC2/AC13). The browser asks wiki+'s own server, which searches YouTube once per
// article title for everyone (lib/server/youtube.ts). `normalizeResponse` turns YouTube's answer into candidates there.

// Shape of the slice of the search.list response we read (others ignored).
interface YouTubeSearchItem {
  id?: { videoId?: string; kind?: string };
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    channelId?: string;
    thumbnails?: Record<
      string,
      { url?: string; width?: number; height?: number } | undefined
    >;
  };
}
interface YouTubeSearchResponse {
  items?: YouTubeSearchItem[];
}

export const youtubeSource: CandidateSource = {
  id: "youtube",

  // The key is the server's. The browser only knows whether there is one (next.config.mjs).
  isEnabled(): boolean {
    return process.env.NEXT_PUBLIC_YOUTUBE_SEARCH === "on";
  },

  async search({ topicTitle }: SourceContext): Promise<RawCandidate[]> {
    if (!this.isEnabled()) return []; // AC1 — no key, no call.
    const res = await fetch(
      `${BASE_PATH}/api/candidates?title=${encodeURIComponent(topicTitle)}`
    );
    if (res.status === 503) throw new SearchesUsedUpError();
    if (!res.ok) throw new Error(`Video search failed: ${res.status}`);
    return res.json();
  },
};

/** Map a raw search.list response to normalized RawCandidate[] (within-set deduped). */
export function normalizeResponse(data: YouTubeSearchResponse): RawCandidate[] {
  const out: RawCandidate[] = [];
  const seen = new Set<string>();
  for (const item of data.items ?? []) {
    const videoId = item.id?.videoId;
    if (!videoId || seen.has(videoId)) continue; // AC7 — within-response dedup.
    seen.add(videoId);
    out.push(toRawCandidate(videoId, item.snippet ?? {}));
  }
  return out;
}

function toRawCandidate(
  videoId: string,
  snippet: NonNullable<YouTubeSearchItem["snippet"]>
): RawCandidate {
  const title = snippet.title ?? "Untitled video";
  const channelTitle = snippet.channelTitle ?? "YouTube creator";
  const channelId = snippet.channelId;
  const thumb = pickThumbnail(snippet.thumbnails);
  // Decision 4: default horizontal; vertical only on a positive Shorts signal —
  // here a portrait thumbnail aspect (search.list exposes no /shorts/ URL or
  // duration, so the aspect-ratio signal is the only one available pre-promote).
  const orientation =
    thumb && thumb.width && thumb.height && thumb.height > thumb.width
      ? "vertical"
      : "horizontal";

  return {
    videoId,
    platform: "youtube",
    platformLabel: "YouTube",
    source: "YouTube",
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    thumbnailUrl: thumb?.url ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    caption: title,
    searchText: `${title} ${snippet.description ?? ""}`.trim(),
    orientation,
    creator: {
      handle: `@${channelTitle.replace(/\s+/g, "").toLowerCase()}`,
      name: channelTitle,
      platform: "youtube",
      url: channelId
        ? `https://www.youtube.com/channel/${channelId}`
        : undefined,
    },
  };
}

/** Prefer the highest-resolution thumbnail the snippet offers. */
function pickThumbnail(
  thumbnails?: NonNullable<YouTubeSearchItem["snippet"]>["thumbnails"]
): { url?: string; width?: number; height?: number } | undefined {
  if (!thumbnails) return undefined;
  return (
    thumbnails.high ?? thumbnails.medium ?? thumbnails.default ?? undefined
  );
}
