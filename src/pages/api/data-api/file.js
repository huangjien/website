import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ApiError } from "../../../lib/apiClient";
import { dataApiRoute, validSegment } from "../../../lib/dataApiRoutes";
import { dataApiFetch } from "../../../lib/dataApiClient";

const isValidPath = (path) => {
  if (typeof path !== "string" || path.length === 0 || path.length > 2048) {
    return false;
  }
  return path.split("/").every(validSegment);
};

/**
 * Streams a single file from the data-api worker:
 * `?path=a/b.png` (assets namespace) or `?project=id&path=a/b.md`
 * (project files). The upstream content type is preserved so the
 * browser can render text, images, audio and video directly.
 */
const handler = dataApiRoute(["GET", "HEAD"], async (req, res) => {
  const { path, project } = req.query;

  if (!isValidPath(path)) {
    throw new ApiError("Invalid file path", 400);
  }
  if (project !== undefined && !validSegment(project)) {
    throw new ApiError("Invalid project id", 400);
  }

  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const pathname = project
    ? `projects/${encodeURIComponent(project)}/files/${encodedPath}`
    : `assets/${encodedPath}`;

  const response = await dataApiFetch(pathname, {
    method: req.method,
    parse: "raw",
  });

  const contentType =
    response.headers.get("Content-Type") || "application/octet-stream";
  res.setHeader("Content-Type", contentType);
  const contentLength = response.headers.get("Content-Length");
  if (contentLength) {
    res.setHeader("Content-Length", contentLength);
  }
  res.status(200);

  if (req.method === "HEAD") {
    res.end();
    return;
  }

  if (!response.body) {
    throw new ApiError("Upstream returned an empty body", 502);
  }

  // Stream instead of buffering: asset size is unbounded and buffering
  // large media would spike route memory.
  try {
    await pipeline(Readable.fromWeb(response.body), res);
  } catch (err) {
    res.destroy(err);
  }
});

export default handler;

export const config = {
  api: {
    externalResolver: true,
  },
};
