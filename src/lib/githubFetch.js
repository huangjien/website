import { fetchWithTimeout, parseErrorResponse } from "./fetchWithTimeout";
import { ApiError } from "./apiRoute";

/**
 * One GitHub API call under the shared request deadline, with the auth,
 * user-agent and media-type headers GitHub requires on every call.
 * @param {string} url - GitHub API URL (typically `${GITHUB_REPO}/…`).
 * @param {Object} [options] - fetch init; `headers` merge over the defaults.
 * @param {number} [timeoutMs=10000]
 * @param {Function} [consume] - Same contract as fetchWithTimeout's consume.
 * @returns {Promise<Response>} The response; status is NOT checked here.
 */
export function githubFetch(url, options = {}, timeoutMs = 10000, consume) {
  const { headers, ...rest } = options;
  return fetchWithTimeout(
    url,
    {
      ...rest,
      headers: {
        Authorization: `token ${process.env.GITHUB_TOKEN}`,
        "User-Agent": "huangjien-blog",
        Accept: "application/vnd.github+json",
        ...headers,
      },
    },
    timeoutMs,
    consume,
  );
}

/**
 * Turn a non-OK GitHub response into the route error layer's ApiError, so
 * `withErrorHandling` renders the body's message with the upstream status.
 * @param {Response} response
 * @returns {Promise<ApiError>}
 */
export async function githubError(response) {
  return new ApiError(await parseErrorResponse(response), response.status);
}
