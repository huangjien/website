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
 * @returns {Promise<{ok: boolean, status: number, body: string|null}>} The upstream status and buffered README.
 */
export const fetchReadme = (timeoutMs = 10000) =>
  fetchWithTimeout(
    aboutUrl,
    {
      method: "GET",
    },
    timeoutMs,
    async (response) => ({
      ok: response.ok,
      status: response.status,
      body: response.ok ? await response.text() : null,
    }),
  );
