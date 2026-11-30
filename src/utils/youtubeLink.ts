/**
 * Strict YouTube URL validation and canonicalization utility shared between
 * frontend and backend. Reconstructs canonical URLs purely from the validated
 * 11-character video ID to eliminate URL/host spoofing.
 */

export const YOUTUBE_ALLOWED_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export interface ParsedYoutubeLink {
  videoId: string;
  canonicalUrl: string;
  thumbnailUrl: string;
}

export function isValidYoutubeVideoId(id: string): boolean {
  return YOUTUBE_VIDEO_ID_RE.test(String(id || ""));
}

/**
 * Parses a YouTube video URL (watch, youtu.be, shorts, embed, live) and returns
 * a strictly canonicalized structure, or `null` if invalid or not a YouTube host.
 */
export function parseYoutubeUrl(raw: string): ParsedYoutubeLink | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed || trimmed.length > 500) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_ALLOWED_HOSTS.has(host)) {
    return null;
  }

  // Disallow embedded credentials in URL
  if (parsed.username || parsed.password) {
    return null;
  }

  let videoId = "";
  const segments = parsed.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "www.youtu.be") {
    videoId = segments[0] || "";
  } else {
    const first = (segments[0] || "").toLowerCase();
    if (first === "watch") {
      videoId = parsed.searchParams.get("v") || "";
    } else if (first === "shorts" || first === "embed" || first === "live" || first === "v") {
      videoId = segments[1] || "";
    } else {
      // Fallback: some mobile/share URLs still carry ?v= on root path
      videoId = parsed.searchParams.get("v") || "";
    }
  }

  if (!isValidYoutubeVideoId(videoId)) {
    return null;
  }

  return {
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}
