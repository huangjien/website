const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extract the 11-character video id from a YouTube URL.
 *
 * Accepts the shapes an author pastes into an article:
 *   - youtube.com/watch?v=ID (including m.youtube.com and extra params)
 *   - youtu.be/ID
 *   - youtube.com/embed/ID, youtube-nocookie.com/embed/ID
 *   - youtube.com/shorts/ID and youtube.com/live/ID
 *
 * Everything else — other hosts, wrong id shape, non-URLs — returns null.
 * Reads structured URL parts only, so a hostile string can never become
 * markup.
 *
 * @param {unknown} rawUrl - The candidate URL
 * @returns {string | null} - The video id, or null
 */
export function parseYouTubeVideoId(rawUrl) {
  if (typeof rawUrl !== "string") {
    return null;
  }

  let url;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const isYouTube =
    host === "youtu.be" ||
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtube-nocookie.com" ||
    host.endsWith(".youtube-nocookie.com");
  if (!isYouTube) {
    return null;
  }

  let candidate = null;
  if (host === "youtu.be") {
    candidate = url.pathname.split("/")[1];
  } else if (url.pathname === "/watch") {
    candidate = url.searchParams.get("v");
  } else {
    const segments = url.pathname.split("/").filter(Boolean);
    if (["embed", "shorts", "live"].includes(segments[0])) {
      candidate = segments[1];
    }
  }

  return candidate && VIDEO_ID_PATTERN.test(candidate) ? candidate : null;
}
