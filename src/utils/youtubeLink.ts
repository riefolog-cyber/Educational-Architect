/**
 * Strict YouTube URL validation and canonicalization utility shared between
 * frontend and backend. Reconstructs canonical URLs purely from the validated
 * 11-character video ID to eliminate URL/host spoofing.
 */

const YOUTUBE_ALLOWED_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const HAS_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

export interface ParsedYoutubeLink {
  videoId: string;
  canonicalUrl: string;
  thumbnailUrl: string;
  startSeconds?: number;
}

function isValidYoutubeVideoId(id: string): boolean {
  return YOUTUBE_VIDEO_ID_RE.test(String(id || ""));
}

/**
 * Parses YouTube timestamp query params (`90`, `90s`, `2m30s`, `1h2m3s`).
 * Returns positive integer seconds capped at 10 hours (36000s), or undefined.
 */
function parseYoutubeTimestampSeconds(raw: string | null): number | undefined {
  const val = String(raw || "").trim().toLowerCase();
  if (!val) return undefined;
  let total = 0;
  if (/^\d+s?$/.test(val)) {
    total = Number.parseInt(val, 10);
  } else {
    const match = val.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    if (!match || (!match[1] && !match[2] && !match[3])) return undefined;
    total =
      (Number.parseInt(match[1] || "0", 10) * 3600) +
      (Number.parseInt(match[2] || "0", 10) * 60) +
      Number.parseInt(match[3] || "0", 10);
  }
  if (!Number.isFinite(total) || total <= 0 || total > 36_000) return undefined;
  return total;
}

export function formatYoutubeTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${m}:${String(rem).padStart(2, "0")}`;
}

/**
 * Parses a YouTube video URL (watch, youtu.be, shorts, embed, live — with or
 * without `https://`) and returns a strictly canonicalized structure, or `null`
 * if invalid or not an allowlisted YouTube host.
 */
export function parseYoutubeUrl(raw: string): ParsedYoutubeLink | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed || trimmed.length > 500) return null;

  // Support scheme-less pastes like "youtu.be/..." or "www.youtube.com/watch?v=..."
  // ONLY when the bare prefix matches an allowlisted YouTube host followed by "/".
  let candidate = trimmed;
  if (!HAS_SCHEME_RE.test(candidate)) {
    const slashIdx = candidate.indexOf("/");
    const bareHost = (slashIdx > 0 ? candidate.slice(0, slashIdx) : "").toLowerCase();
    if (!YOUTUBE_ALLOWED_HOSTS.has(bareHost)) {
      return null;
    }
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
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

  // Disallow embedded credentials and non-standard ports in URL
  if (parsed.username || parsed.password) {
    return null;
  }
  if (parsed.port && parsed.port !== "443" && parsed.port !== "80") {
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

  const startSeconds = parseYoutubeTimestampSeconds(
    parsed.searchParams.get("t") || parsed.searchParams.get("start")
  );

  return {
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    ...(startSeconds ? { startSeconds } : {}),
  };
}
