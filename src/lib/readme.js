import { aboutUrl } from "./global";
import { fetchWithTimeout } from "./fetchWithTimeout";

/**
 * Fetch the repository README that backs the /about page.
 *
 * Single source of truth for the upstream request: the build-time
 * prerender and the runtime API route share it, so both read the same
 * document with the same timeout.
 *
 * @param {number} timeoutMs - Abort the upstream request after this many ms.
 * @returns {Promise<Response>} The upstream response; the caller reads the body.
 */
export const fetchReadme = (timeoutMs = 10000) =>
  fetchWithTimeout(
    aboutUrl,
    {
      method: "GET",
    },
    timeoutMs,
  );
