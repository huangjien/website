import { withErrorHandling, ApiError, ensureMethod } from "./apiClient";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../pages/api/auth/[...nextauth]";

/** Mirrors the worker's `validSegment` (services/data-api/policy.mjs). */
export const validSegment = (segment) =>
  typeof segment === "string" &&
  segment.length > 0 &&
  !segment.startsWith(".") &&
  !/[\/\\\u0000-\u001f\u007f]/u.test(segment);

export function listParams(query) {
  const params = {};
  if (query.limit !== undefined && query.limit !== "") {
    const limit = Number(query.limit);
    if (Number.isFinite(limit)) {
      params.limit = limit;
    }
  }
  if (query.after) {
    params.after = query.after;
  }
  return params;
}

/**
 * Session-guarded route wrapper: method whitelist → getServerSession 401 →
 * no-store, then the per-route handler.
 */
export const dataApiRoute = (methods, handle) =>
  withErrorHandling(async (req, res) => {
    if (!ensureMethod(req, res, methods)) {
      return;
    }

    const session = await getServerSession(req, res, authOptions);
    if (!session) {
      throw new ApiError("Unauthorized", 401);
    }

    res.setHeader("Cache-Control", "no-store");

    await handle(req, res);
  });
