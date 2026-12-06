/**
 * OpenAPI 3.1 description of the public file API under /api/v1/.
 * Served as JSON at /api/v1/openapi.json (see worker.mjs).
 * The token-admin endpoints under /admin/tokens/api are intentionally
 * excluded: they are a management UI, not part of the file API.
 */
const bearerAuth = {
  type: "http",
  scheme: "bearer",
  description:
    "Business token exactly as printed at creation: `<32-hex id>.<64-hex secret>`. A `write` token can also read; a `read` token cannot upload.",
};

const limitParam = {
  name: "limit",
  in: "query",
  required: false,
  schema: { type: "integer", minimum: 1, maximum: 500, default: 100 },
  description:
    "Page size. Pass the previous `next` value back as `after` until it is null.",
};
const afterParam = {
  name: "after",
  in: "query",
  required: false,
  schema: { type: "string", maxLength: 2048 },
  description: "Opaque cursor: the `next` value from the previous page.",
};
const projectParam = {
  name: "project",
  in: "path",
  required: true,
  schema: { type: "string", maxLength: 255 },
  description: "Project identifier as returned by GET /api/v1/projects.",
};
const pathParam = {
  name: "path",
  in: "path",
  required: true,
  schema: { type: "string", maxLength: 2048 },
  description:
    "File path, `/`-separated; may span multiple segments. URL-encode each segment individually. Segments must be non-empty, must not start with `.`, and may not contain `\\` or control characters.",
};

const jsonBody = (schema) => ({
  description: "JSON response",
  content: { "application/json": { schema } },
});
const errorResponse = (description) => ({
  description,
  content: {
    "application/json": { schema: { $ref: "#/components/schemas/Error" } },
  },
});
const unauthorized = () => ({
  description: "Missing, malformed, revoked, or expired bearer token.",
  content: {
    "application/json": { schema: { $ref: "#/components/schemas/Error" } },
  },
  headers: { "WWW-Authenticate": { schema: { type: "string" } } },
});
const notFound = () =>
  errorResponse("Unknown path, project, or file (`not_found`).");

const pageParams = [limitParam, afterParam];

const methodNotAllowed = () =>
  errorResponse("`method_not_allowed`; only GET is supported.");

const listEndpoint = (itemRef, summary, operationId, description) => ({
  summary,
  operationId,
  description,
  security: [{ bearerAuth: [] }],
  parameters: pageParams,
  responses: {
    200: jsonBody({
      type: "object",
      required: ["items", "next"],
      properties: {
        items: { type: "array", items: { $ref: itemRef } },
        next: {
          type: ["string", "null"],
          description: "Cursor for the next page; null on the last page.",
        },
      },
    }),
    400: errorResponse("Invalid pagination parameters (`invalid_pagination`)."),
    401: unauthorized(),
  },
});

const downloadResponses = {
  200: {
    description:
      "File content. Headers: `Content-Type` (stored media type), `Content-Length`, `X-Content-SHA256` (SHA-256 of the content), `Content-Disposition: attachment`.",
    content: { "*/*": { schema: { type: "string", format: "binary" } } },
  },
  401: unauthorized(),
  404: notFound(),
  503: errorResponse(
    "The index lists the file but its content is missing from storage (`object_unavailable`).",
  ),
};
const headResponses = {
  200: {
    description:
      "Same headers as GET (Content-Type, Content-Length, X-Content-SHA256), no body.",
    content: {},
  },
  401: unauthorized(),
  404: notFound(),
  503: errorResponse("Content missing from storage (`object_unavailable`)."),
};
const putResponses = {
  200: jsonBody({ $ref: "#/components/schemas/UploadedFile" }),
  201: jsonBody({ $ref: "#/components/schemas/UploadedFile" }),
  400: errorResponse(
    "`invalid_path`, `invalid_checksum` (X-Content-SHA256 is not 64 hex chars), or `invalid_content_type`.",
  ),
  401: unauthorized(),
  403: errorResponse(
    "Token scope is `read`; uploads need `write` (`forbidden`).",
  ),
  411: errorResponse("Content-Length header missing (`length_required`)."),
  413: errorResponse("Body larger than 25 MiB (`file_too_large`)."),
  415: errorResponse(
    "`unsupported_media_type`: projects derive the media type from the file extension and reject `image/*` and `video/*`.",
  ),
  422: errorResponse(
    "Body length or SHA-256 does not match the headers (`checksum_or_size_mismatch`).",
  ),
};
const checksumHeader = {
  name: "X-Content-SHA256",
  in: "header",
  required: true,
  schema: { type: "string", pattern: "^[a-f0-9]{64}$" },
  description: "Lowercase hex SHA-256 of the raw request body.",
};
const lengthHeader = {
  name: "Content-Length",
  in: "header",
  required: true,
  schema: { type: "integer", maximum: 26214400 },
  description: "Byte length of the body; uploads are capped at 25 MiB.",
};
const uploadRequest = {
  description: "Raw file bytes. No multipart, no base64.",
  content: { "*/*": { schema: { type: "string", format: "binary" } } },
};

const projectFileParam = [projectParam, pathParam];

export default {
  openapi: "3.1.0",
  info: {
    title: "AI Video Factory Data API",
    version: "1.0.0",
    license: { name: "MIT", identifier: "MIT" },
    description:
      "Content-addressed file storage for the AI Video Factory workspace. A D1 index maps names to SHA-256 keys; a private R2 bucket stores bytes. Download with `GET`, inspect with `HEAD`, upload with `PUT` (write scope). Lists are paginated: pass each response's `next` value back as `after` until it is null.",
  },
  servers: [
    { url: "https://data.huangjien.com", description: "Production" },
    { url: "http://127.0.0.1:8789", description: "Local wrangler dev" },
  ],
  security: [{ bearerAuth: [] }],
  tags: [
    {
      name: "meta",
      description: "Liveness and machine-readable API description",
    },
    { name: "projects", description: "Per-project files" },
    { name: "backlog", description: "The backlog.yaml idea document" },
    { name: "assets", description: "Shared asset files" },
  ],
  paths: {
    "/api/v1/health": {
      get: {
        tags: ["meta"],
        summary: "Public liveness check",
        operationId: "getHealth",
        security: [],
        responses: {
          200: jsonBody({
            type: "object",
            required: ["status"],
            properties: { status: { type: "string", const: "ok" } },
          }),
          405: methodNotAllowed(),
        },
      },
    },
    "/api/v1/openapi.json": {
      get: {
        tags: ["meta"],
        summary: "This document",
        operationId: "getOpenApiDocument",
        security: [],
        responses: {
          200: jsonBody({ type: "object" }),
          405: methodNotAllowed(),
        },
      },
    },
    "/api/v1/projects": {
      get: listEndpoint(
        "#/components/schemas/ProjectEntry",
        "List projects",
        "listProjects",
        "Project identifiers with the time of their most recent file write, derived from indexed files, ordered by id. Projects with no indexed files do not appear.",
      ),
    },
    "/api/v1/projects/{project}/files": {
      get: listEndpoint(
        "#/components/schemas/FileEntry",
        "List a project's files",
        "listProjectFiles",
        "Files under one project namespace, ordered by path.",
      ),
      parameters: [projectParam],
    },
    "/api/v1/projects/{project}/files/{path}": {
      parameters: projectFileParam,
      get: {
        tags: ["projects"],
        summary: "Download a project file",
        operationId: "downloadProjectFile",
        security: [{ bearerAuth: [] }],
        responses: downloadResponses,
      },
      head: {
        tags: ["projects"],
        summary: "Inspect a project file",
        operationId: "headProjectFile",
        security: [{ bearerAuth: [] }],
        responses: headResponses,
      },
      put: {
        tags: ["projects"],
        summary: "Upload a project file (write scope)",
        operationId: "uploadProjectFile",
        description:
          "The media type is derived from the file extension (see policy.mjs); `image/*` and `video/*` uploads are rejected for project files.",
        security: [{ bearerAuth: [] }],
        parameters: [checksumHeader, lengthHeader],
        requestBody: uploadRequest,
        responses: putResponses,
      },
    },
    "/api/v1/backlog": {
      get: {
        tags: ["backlog"],
        summary: "Download the backlog document",
        description:
          "The `backlog.yaml` document (schema `backlog/1`: a list of `ideas` with id, topic, status, note, anchors, and inline markdown `content`). Stored under a dedicated `backlog` namespace, served as `application/yaml`.",
        operationId: "downloadBacklog",
        security: [{ bearerAuth: [] }],
        responses: downloadResponses,
      },
      head: {
        tags: ["backlog"],
        summary: "Inspect the backlog document",
        operationId: "headBacklog",
        security: [{ bearerAuth: [] }],
        responses: headResponses,
      },
      put: {
        tags: ["backlog"],
        summary: "Replace the backlog document (write scope)",
        description:
          "Replaces the single `backlog.yaml` document; the media type is fixed to `application/yaml` (derived from the fixed path). 404 on GET/HEAD until the first upload.",
        operationId: "uploadBacklog",
        security: [{ bearerAuth: [] }],
        parameters: [checksumHeader, lengthHeader],
        requestBody: uploadRequest,
        responses: putResponses,
      },
    },
    "/api/v1/assets": {
      get: listEndpoint(
        "#/components/schemas/FileEntry",
        "List assets",
        "listAssets",
        "Files under the shared `assets` namespace, ordered by path.",
      ),
    },
    "/api/v1/assets/{path}": {
      parameters: [pathParam],
      get: {
        tags: ["assets"],
        summary: "Download an asset",
        operationId: "downloadAsset",
        security: [{ bearerAuth: [] }],
        responses: downloadResponses,
      },
      head: {
        tags: ["assets"],
        summary: "Inspect an asset",
        operationId: "headAsset",
        security: [{ bearerAuth: [] }],
        responses: headResponses,
      },
      put: {
        tags: ["assets"],
        summary: "Upload an asset (write scope)",
        operationId: "uploadAsset",
        description:
          "The `Content-Type` header is stored as the media type (default `application/octet-stream`).",
        security: [{ bearerAuth: [] }],
        parameters: [checksumHeader, lengthHeader],
        requestBody: uploadRequest,
        responses: putResponses,
      },
    },
  },
  components: {
    securitySchemes: { bearerAuth },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "string",
            description: "Machine-readable error code.",
          },
          requestId: {
            type: "string",
            format: "uuid",
            description: "Present on 500 responses; quote it when reporting.",
          },
        },
      },
      ProjectEntry: {
        type: "object",
        required: ["id", "updated_at"],
        properties: {
          id: { type: "string" },
          updated_at: {
            type: "integer",
            description:
              "Unix seconds of the project's most recent file write.",
          },
        },
      },
      FileEntry: {
        type: "object",
        required: ["path", "sha256", "size", "media_type", "updated_at"],
        properties: {
          path: { type: "string" },
          sha256: { type: "string", pattern: "^[a-f0-9]{64}$" },
          size: { type: "integer", minimum: 0 },
          media_type: { type: "string" },
          updated_at: {
            type: "integer",
            description: "Unix seconds of the last write.",
          },
        },
      },
      UploadedFile: {
        type: "object",
        required: ["path", "sha256", "size", "media_type", "updated_at"],
        properties: {
          path: { type: "string" },
          sha256: { type: "string", pattern: "^[a-f0-9]{64}$" },
          size: { type: "integer", minimum: 0 },
          media_type: { type: "string" },
          updated_at: {
            type: "integer",
            description: "Unix seconds of the last write.",
          },
        },
      },
    },
  },
};
