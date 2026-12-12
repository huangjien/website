/**
 * Fetch with a deadline. Pass a consumer to include body reads in the same deadline.
 * @template T
 * @param {string} url
 * @param {RequestInit} options
 * @param {number} timeoutMs
 * @param {(response: Response) => T | Promise<T>} [consume]
 * @returns {Promise<Response | T>}
 */
export async function fetchWithTimeout(
  url,
  options = {},
  timeoutMs = 10000,
  consume,
) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: options.signal
        ? AbortSignal.any([options.signal, controller.signal])
        : controller.signal,
    });
    return consume ? await consume(response) : response;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function parseErrorResponse(response) {
  try {
    const text = await response.text();
    if (!text) {
      return `Request failed with status ${response.status}`;
    }
    try {
      const json = JSON.parse(text);
      return json?.message || json?.error || text;
    } catch {
      return text;
    }
  } catch {
    return `Request failed with status ${response.status}`;
  }
}
