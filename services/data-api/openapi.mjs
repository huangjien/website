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
    "/api/v1/factory/schema": {
      get: {
        tags: ["factory"],
        summary: "The factory mirror's manifest",
        description:
          "The source schema version the mirror implements and the tables it mirrors, each with the source table it comes from, the columns it accepts, and the columns that name a row. `video db push` reads this before exporting.",
        operationId: "getFactorySchema",
        security: [{ bearerAuth: [] }],
        responses: {
          200: jsonBody({
            type: "object",
            required: ["schema", "schemaVersion", "tables"],
            properties: {
              schema: { type: "string", const: "factory/1" },
              schemaVersion: { type: "integer" },
              tables: {
                type: "object",
                additionalProperties: {
                  type: "object",
                  required: ["source", "table", "columns", "key"],
                  properties: {
                    source: { type: "string" },
                    table: { type: "string" },
                    columns: { type: "array", items: { type: "string" } },
                    key: { type: "array", items: { type: "string" } },
                  },
                },
              },
            },
          }),
          401: unauthorized(),
          405: methodNotAllowed(),
        },
      },
    },
    "/api/v1/factory/ideas": {
      get: {
        tags: ["factory"],
        summary: "Read the mirrored ideas",
        description:
          "The mirror's ideas with their published links, ordered by ordinal. Includes the state of the import that wrote them: the source schema version it was written by and when it landed. The website refuses a mirror whose schema version is newer than it understands.",
        operationId: "readFactoryIdeas",
        security: [{ bearerAuth: [] }],
        responses: {
          200: jsonBody({
            type: "object",
            required: ["schemaVersion", "importedAt", "ideas"],
            properties: {
              schemaVersion: {
                type: ["integer", "null"],
                description: "Null when the mirror has never been imported.",
              },
              importedAt: { type: ["string", "null"] },
              ideas: {
                type: "array",
                items: { $ref: "#/components/schemas/MirrorIdea" },
              },
            },
          }),
          401: unauthorized(),
          405: methodNotAllowed(),
        },
      },
    },
    "/api/v1/factory/import": {
      put: {
        tags: ["factory"],
        summary: "Import the factory database's rows (write scope)",
        description:
          'NDJSON, one `{"table": "...", "row": {...}}` per line — the shape `video db export --jsonl` writes. The `X-Factory-Tables` header declares the covered tables; `X-Factory-Schema-Version` declares the source schema version. Each declared table is replaced by the rows the body carries, one transaction per table; the import is recorded last. With `X-Factory-Mode: merge` the import upserts the rows the body carries instead and leaves every other row untouched — the incremental path a pipeline mutation pushes through, so a change costs a handful of row writes rather than a full-table rewrite.',
        operationId: "importFactoryRows",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "X-Factory-Tables",
            in: "header",
            required: true,
            schema: { type: "string" },
            description:
              "Comma-separated mirrored table names the body covers.",
          },
          {
            name: "X-Factory-Schema-Version",
            in: "header",
            required: true,
            schema: { type: "integer" },
            description:
              "The source database's schema version. A version newer than the mirror implements is refused (409).",
          },
          {
            name: "X-Factory-Mode",
            in: "header",
            required: false,
            schema: { type: "string", enum: ["full", "merge"] },
            description:
              "`full` (default) replaces each declared table with the rows the body carries; `merge` upserts the body's rows and leaves every other row alone.",
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/x-ndjson": {
              schema: {
                type: "object",
                required: ["table", "row"],
                properties: {
                  table: { type: "string" },
                  row: { type: "object", additionalProperties: true },
                },
              },
            },
          },
        },
        responses: {
          200: jsonBody({
            type: "object",
            required: ["schemaVersion", "counts", "importedAt"],
            properties: {
              schemaVersion: { type: "integer" },
              counts: {
                type: "object",
                description: "Rows written per mirrored table.",
                additionalProperties: { type: "integer" },
              },
              importedAt: { type: "string" },
            },
          }),
          400: errorResponse(
            "invalid_json, unknown_table, table_not_declared, invalid_row, missing_column, unknown_column, invalid_value, missing_tables, invalid_schema_version.",
          ),
          401: unauthorized(),
          403: errorResponse("The token is not a write token."),
          405: methodNotAllowed(),
          409: errorResponse(
            "unsupported_schema_version: the source database is newer than the mirror implements.",
          ),
        },
      },
    },
    "/api/v1/corpus/schema": {
      get: {
        tags: ["corpus"],
        summary: "The corpus mirror's manifest",
        description:
          "The source schema version the corpus mirror implements and the tables it mirrors, each with the D1 table rows land in, the source columns it accepts (the derived `content_sha`/`embedded_at` pair is excluded — the client sends source columns only), and the columns that name a row.",
        operationId: "getCorpusSchema",
        security: [{ bearerAuth: [] }],
        responses: {
          200: jsonBody({
            type: "object",
            required: ["schema", "schemaVersion", "tables"],
            properties: {
              schema: { type: "string", const: "corpus/1" },
              schemaVersion: { type: "integer" },
              tables: {
                type: "object",
                additionalProperties: {
                  type: "object",
                  required: ["table", "columns", "key"],
                  properties: {
                    table: { type: "string" },
                    columns: { type: "array", items: { type: "string" } },
                    key: { type: "array", items: { type: "string" } },
                  },
                },
              },
            },
          }),
          401: unauthorized(),
          405: methodNotAllowed(),
        },
      },
    },
    "/api/v1/corpus/import": {
      put: {
        tags: ["corpus"],
        summary: "Import the novel corpus's rows (write scope)",
        description:
          'NDJSON, one `{"table": "...", "row": {...}}` per line. The `X-Corpus-Tables` header declares the covered tables. Every row is upserted into D1; the worker builds each row\'s embedding text, hashes it into `content_sha`, and re-embeds only the rows whose hash changed — via Workers AI into the Vectorize index. An unchanged corpus costs no embedding calls.',
        operationId: "importCorpusRows",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "X-Corpus-Tables",
            in: "header",
            required: true,
            schema: { type: "string" },
            description: "Comma-separated corpus table names the body covers.",
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/x-ndjson": {
              schema: {
                type: "object",
                required: ["table", "row"],
                properties: {
                  table: { type: "string" },
                  row: { type: "object", additionalProperties: true },
                },
              },
            },
          },
        },
        responses: {
          200: jsonBody({
            type: "object",
            required: ["counts", "embedded", "importedAt"],
            properties: {
              counts: {
                type: "object",
                description: "Rows written per table.",
                additionalProperties: { type: "integer" },
              },
              embedded: {
                type: "object",
                description: "Rows embedded per table.",
                additionalProperties: { type: "integer" },
              },
              importedAt: { type: "string" },
            },
          }),
          400: errorResponse(
            "invalid_json, unknown_table, table_not_declared, invalid_row, missing_column, unknown_column, invalid_value, missing_tables.",
          ),
          401: unauthorized(),
          403: errorResponse("The token is not a write token."),
          405: methodNotAllowed(),
        },
      },
    },
    "/api/v1/corpus/search": {
      post: {
        tags: ["corpus"],
        summary: "Semantic search over the corpus",
        description:
          "Embeds the query and returns the nearest corpus rows from the Vectorize index, best score first, each with a snippet cut from the row's own embedding text. Any valid token may search; `table` restricts the search to one registered table.",
        operationId: "searchCorpus",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["query"],
                properties: {
                  query: { type: "string" },
                  k: {
                    type: "integer",
                    minimum: 1,
                    maximum: 25,
                    description: "How many hits; default 8.",
                  },
                  table: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          200: jsonBody({
            type: "object",
            required: ["matches"],
            properties: {
              matches: {
                type: "array",
                items: {
                  type: "object",
                  required: ["table", "id", "score", "title", "snippet"],
                  properties: {
                    table: { type: "string" },
                    id: { type: "string" },
                    score: { type: "number" },
                    title: { type: "string" },
                    snippet: { type: "string" },
                  },
                },
              },
            },
          }),
          400: errorResponse("invalid_query, invalid_k, unknown_table."),
          401: unauthorized(),
          405: methodNotAllowed(),
        },
      },
    },
    "/api/v1/corpus/export": {
      get: {
        tags: ["corpus"],
        summary: "Export the corpus as NDJSON import lines",
        description:
          "Every corpus row as `corpus/import`-shaped NDJSON — source columns only, the derived `content_sha`/`embedded_at` pair stays server-side. The read path a read-only client syncs a local mirror through: pull once per change, upsert locally. `tables` narrows the dump; omit it for all five tables.",
        operationId: "exportCorpus",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "tables",
            in: "query",
            required: false,
            schema: { type: "string" },
            description:
              "Comma-separated corpus table names; omit for every table.",
          },
        ],
        responses: {
          200: {
            description: 'NDJSON, one `{"table", "row"}` per line.',
            content: { "application/x-ndjson": { schema: { type: "string" } } },
          },
          400: errorResponse("unknown_table."),
          401: unauthorized(),
          405: methodNotAllowed(),
        },
      },
    },
    "/api/v1/corpus/row": {
      get: {
        tags: ["corpus"],
        summary: "Read corpus rows by key",
        description:
          "With `table` and `id`, the single row (source columns only) or 404. With `table` alone, every row of that table.",
        operationId: "readCorpusRow",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "table",
            in: "query",
            required: true,
            schema: { type: "string" },
            description: "A registered corpus table name.",
          },
          {
            name: "id",
            in: "query",
            required: false,
            schema: { type: "string" },
            description: "The row's key; omit to list the whole table.",
          },
        ],
        responses: {
          200: jsonBody({
            oneOf: [
              { type: "object", additionalProperties: true },
              {
                type: "object",
                required: ["rows"],
                properties: {
                  rows: { type: "array", items: { type: "object" } },
                },
              },
            ],
          }),
          400: errorResponse("unknown_table."),
          401: unauthorized(),
          404: errorResponse("No row with that id."),
          405: methodNotAllowed(),
        },
      },
      put: {
        tags: ["corpus"],
        summary: "Upsert one corpus row (write scope)",
        description:
          'JSON `{"table", "row"}` — the same embed-on-change contract as the bulk import: the worker recomputes the row\'s embedding text hash and re-embeds only when an embed-column value actually changed. A write that touches no embed column costs no embedding call.',
        operationId: "upsertCorpusRow",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["table", "row"],
                properties: {
                  table: { type: "string" },
                  row: { type: "object", additionalProperties: true },
                },
              },
            },
          },
        },
        responses: {
          200: jsonBody({
            type: "object",
            required: ["counts", "embedded", "importedAt"],
            properties: {
              counts: {
                type: "object",
                additionalProperties: { type: "integer" },
              },
              embedded: {
                type: "object",
                additionalProperties: { type: "integer" },
              },
              importedAt: { type: "string" },
            },
          }),
          400: errorResponse(
            "invalid_row, unknown_table, missing_column, unknown_column, invalid_value.",
          ),
          401: unauthorized(),
          403: errorResponse("The token is not a write token."),
          405: methodNotAllowed(),
        },
      },
      delete: {
        tags: ["corpus"],
        summary: "Delete one corpus row and its vector (write scope)",
        description:
          "Removes the D1 row and the Vectorize vector, whose id derives from the row id alone. No row, no embedding — ever.",
        operationId: "deleteCorpusRow",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "table",
            in: "query",
            required: true,
            schema: { type: "string" },
          },
          {
            name: "id",
            in: "query",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          200: jsonBody({
            type: "object",
            required: ["deleted", "vectorId"],
            properties: {
              deleted: {
                type: "boolean",
                description: "False when the D1 row was already gone.",
              },
              vectorId: { type: "string" },
            },
          }),
          400: errorResponse("invalid_params, unknown_table."),
          401: unauthorized(),
          403: errorResponse("The token is not a write token."),
          405: methodNotAllowed(),
        },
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
      MirrorIdea: {
        type: "object",
        required: [
          "id",
          "ordinal",
          "topic",
          "status",
          "source",
          "created",
          "payload",
          "links",
        ],
        properties: {
          id: { type: "string" },
          ordinal: { type: ["integer", "null"] },
          topic: { type: "string" },
          status: { type: "string" },
          project: { type: ["string", "null"] },
          source: { type: "string" },
          created: { type: "string" },
          judgeScore: { type: ["number", "null"] },
          judgeRank: { type: ["integer", "null"] },
          judgeEligible: { type: ["integer", "null"] },
          judgedAt: { type: ["string", "null"] },
          payload: {
            type: "string",
            description:
              "The entry's full JSON: the authoritative copy of the idea.",
          },
          links: {
            type: "array",
            items: {
              type: "object",
              required: ["lane", "url"],
              properties: {
                lane: { type: "string" },
                url: { type: "string" },
                platform: { type: ["string", "null"] },
                videoId: { type: ["string", "null"] },
              },
            },
          },
        },
      },
    },
  },
};
