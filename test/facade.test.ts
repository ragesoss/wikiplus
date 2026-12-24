import { describe, expect, it } from "vitest";
import {
  isShortShareLink,
  linkProblem,
  fullLink,
  parseVideoUrl,
} from "@/lib/embed/facade";

// AC11 (click-to-load / embed-never-host) + AC18 (Add-by-link platform detection).
// The facade parses a pasted URL into the minimal metadata we store ourselves.

describe("parseVideoUrl — YouTube (AC11 youtube-nocookie embed)", () => {
  it("parses a youtu.be short link", () => {
    const p = parseVideoUrl("https://youtu.be/sQK3Yr4Sc_k");
    expect(p?.platform).toBe("youtube");
    expect(p?.videoId).toBe("sQK3Yr4Sc_k");
    expect(p?.embedUrl).toBe(
      "https://www.youtube-nocookie.com/embed/sQK3Yr4Sc_k"
    );
  });

  it("parses a youtu.be link with a slash after the video", () => {
    const p = parseVideoUrl("https://youtu.be/sQK3Yr4Sc_k/?si=x");
    expect(p?.videoId).toBe("sQK3Yr4Sc_k");
  });

  it("parses a watch?v= link", () => {
    const p = parseVideoUrl("https://www.youtube.com/watch?v=CMiPYHNNg28");
    expect(p?.platform).toBe("youtube");
    expect(p?.embedUrl).toContain("youtube-nocookie.com/embed/CMiPYHNNg28");
  });

  it("parses a /shorts/ link", () => {
    const p = parseVideoUrl("https://www.youtube.com/shorts/K5HAWlTJsgk");
    expect(p?.videoId).toBe("K5HAWlTJsgk");
  });

  it("parses a /live/ link", () => {
    const p = parseVideoUrl("https://www.youtube.com/live/K5HAWlTJsgk?si=x");
    expect(p?.videoId).toBe("K5HAWlTJsgk");
    expect(p?.embedUrl).toBe(
      "https://www.youtube-nocookie.com/embed/K5HAWlTJsgk"
    );
  });

  it("always uses the privacy-preserving youtube-nocookie host (never youtube.com embed)", () => {
    const p = parseVideoUrl("https://youtu.be/abc123");
    expect(p?.embedUrl).toContain("youtube-nocookie.com");
    expect(p?.embedUrl).not.toContain("www.youtube.com/embed");
  });

  it("derives the thumbnail from i.ytimg.com (no extra network call)", () => {
    const p = parseVideoUrl("https://youtu.be/abc123");
    expect(p?.thumbnailUrl).toBe("https://i.ytimg.com/vi/abc123/hqdefault.jpg");
  });
});

describe("parseVideoUrl — TikTok / Instagram (AC18)", () => {
  it("parses a TikTok video link and captures the URL @handle (D1)", () => {
    const p = parseVideoUrl(
      "https://www.tiktok.com/@theactionlabshorts/video/7183824397071846699"
    );
    expect(p?.platform).toBe("tiktok");
    expect(p?.videoId).toBe("7183824397071846699");
    expect(p?.creatorHandle).toBe("@theactionlabshorts");
  });

  it("captures the @junglygarden handle from the motivating-case URL (D1/AC3)", () => {
    const p = parseVideoUrl(
      "https://www.tiktok.com/@junglygarden/video/7242553660062944558"
    );
    expect(p?.creatorHandle).toBe("@junglygarden");
  });

  it("leaves creatorHandle undefined for a TikTok form without an @segment", () => {
    const p = parseVideoUrl("https://www.tiktok.com/video/7183824397071846699");
    expect(p?.platform).toBe("tiktok");
    expect(p?.creatorHandle).toBeUndefined();
  });

  it("leaves creatorHandle undefined for YouTube (no clean URL handle — AC12)", () => {
    expect(parseVideoUrl("https://youtu.be/abc123")?.creatorHandle).toBeUndefined();
  });

  it("parses an Instagram reel link", () => {
    const p = parseVideoUrl("https://www.instagram.com/reel/ABC123/");
    expect(p?.platform).toBe("instagram");
    expect(p?.videoId).toBe("ABC123");
  });
});

describe("parseVideoUrl — rejection (AC18 error state)", () => {
  it("returns null for a non-URL string", () => {
    expect(parseVideoUrl("not a url")).toBeNull();
  });

  it("returns null for an unrecognized host", () => {
    expect(parseVideoUrl("https://evil.test/watch?v=x")).toBeNull();
  });

  it("returns null for a YouTube URL with no video id", () => {
    expect(parseVideoUrl("https://www.youtube.com/")).toBeNull();
  });

  it.each([
    "javascript://www.youtube.com/watch?v=sQK3Yr4Sc_k%0aalert(1)",
    "ftp://www.youtube.com/watch?v=sQK3Yr4Sc_k",
    "https://www.youtube.com/watch?v=../../login",
    "https://youtu.be/%22onload=alert(1)",
  ])("returns null for %s", (link) => {
    expect(parseVideoUrl(link)).toBeNull();
  });
});

describe("short share links — the video is known only after a redirect", () => {
  const SHORT = [
    "https://vm.tiktok.com/ZMh1abcd2/",
    "https://vt.tiktok.com/ZS1abcd2/",
    "https://www.tiktok.com/t/ZT8abcd12/",
    "https://www.instagram.com/share/reel/BAabcdEfg",
    "https://www.instagram.com/share/BAabcdEfg/",
  ];

  it.each(SHORT)("%s is one, and never passes for a video", (link) => {
    expect(isShortShareLink(link)).toBe(true);
    expect(parseVideoUrl(link)).toBeNull();
    expect(linkProblem(link)).toMatch(
      /^This is a short share link.*copy the full address that appears\.$/
    );
  });

  it.each([
    "https://www.tiktok.com/@junglygarden/video/7212345678901234567",
    "https://www.instagram.com/reel/CoDe_123-/?igsh=abc",
    "https://www.instagram.com/shareefa/reel/CoDe_123-/",
    "https://youtu.be/sQK3Yr4Sc_k",
    "https://example.org/t/share/",
    "not a link",
  ])("%s isn't one", (link) => {
    expect(isShortShareLink(link)).toBe(false);
  });

  it("anything else that can't be read is just not recognized", () => {
    for (const link of ["https://example.org/video", "not a link", ""])
      expect(linkProblem(link)).toMatch(/^Unrecognized link/);
  });
});

describe("fullLink — a link the way people type or copy it", () => {
  it("adds the https:// that is missing, and touches nothing else", () => {
    expect(fullLink("youtu.be/sQK3Yr4Sc_k")).toBe("https://youtu.be/sQK3Yr4Sc_k");
    expect(fullLink("  www.tiktok.com/@a/video/7100000000000000000\n")).toBe(
      "https://www.tiktok.com/@a/video/7100000000000000000"
    );
    expect(fullLink("http://youtu.be/sQK3Yr4Sc_k")).toBe("http://youtu.be/sQK3Yr4Sc_k");
    expect(fullLink("")).toBe("");
  });
});
