import { fetchWithTimeout } from "./fetchWithTimeout";
import { ApiError } from "./apiClient";

const DEFAULT_BASE_URL = "https://data.huangjien.com/api/v1/";
const MAX_AFTER_LENGTH = 2048;

function sanitizeParams(params) {
  const sanitized = { limit: 100 };
  if (!params) {
    return sanitized;
  }
  if (params.limit !== undefined) {
    const limit = Math.round(Number(params.limit));
    if (!Number.isFinite(limit)) {
      throw new ApiError("Invalid limit", 400);
    }
    sanitized.limit = Math.min(500, Math.max(1, limit));
  }
  if (params.after !== undefined) {
    const after = String(params.after);
    if (after.length > MAX_AFTER_LENGTH) {
      throw new ApiError("Invalid after cursor", 400);
    }
    sanitized.after = after;
  }
  return sanitized;
}
function buildUrl(pathname, params, admin = false) {
  const base = process.env.DATA_API_BASE_URL || DEFAULT_BASE_URL;
  const root = base.endsWith("/") ? base : `${base}/`;
  // Admin endpoints live at the worker origin root (/admin/tokens/api),
  // outside the /api/v1/ base; business endpoints are base-relative.
  const url = admin
    ? new URL(pathname.replace(/^\//, ""), new URL(root).origin + "/")
    : new URL(pathname.replace(/^\//, ""), root);
  url.searchParams.set("limit", String(params.limit));
  if (params.after) {
    url.searchParams.set("after", params.after);
  }
  return url.toString();
}

/**
 * Server-only fetch helper for the Cloudflare data-api worker.
 * Never logs token values.
 */

export async function dataApiFetch(
  pathname,
  { method = "GET", params, body, admin = false, parse = "json" } = {},
) {
  const token = admin
    ? process.env.DATA_API_ADMIN_KEY
    : process.env.DATA_API_TOKEN;
  if (!token) {
    throw new ApiError("Data API is not configured", 500);
  }

  const url = buildUrl(pathname, sanitizeParams(params), admin);
  const options = {
    method,
    headers: { Authorization: `Bearer ${token}` },
  };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let response;
  let usedBinding = false;
  try {
    // In the deployed worker prefer the DATA_API service binding:
    // worker-to-worker on the same account, no public edge (whose WAF can
    // 403 server-originated fetches). Elsewhere use the public endpoint.
    const context = globalThis[Symbol.for("__cloudflare-context__")];
    const binding = context?.env?.DATA_API;
    if (binding) {
      usedBinding = true;
      response = await binding.fetch(url, options);
    } else {
      response = await fetchWithTimeout(url, options, 10000);
    }
  } catch {
    if (!usedBinding || !["GET", "HEAD"].includes(method.toUpperCase())) {
      throw new ApiError("Data API unreachable", 502);
    }
    // The binding failed (e.g. data-api worker not running in a local
    // preview) — retry once over the public endpoint.
    try {
      response = await fetchWithTimeout(url, options, 10000);
    } catch {
      throw new ApiError("Data API unreachable", 502);
    }
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const code = errorData?.error || `HTTP ${response.status}`;
    throw new ApiError(`Data API error: ${code}`, response.status);
  }

  if (parse === "raw") {
    return response;
  }
  if (parse === "text") return response.text();
  return response.status === 204 ? null : response.json();
}
