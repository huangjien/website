import assetsPage from "./assets.html";
import projectsPage from "./projects.html";
import backlogPage from "./backlog.html";
import openapi from "./openapi.mjs";
import { tokenAdmin } from "./admin.mjs";
import { projectMediaType, sha256, validSegment } from "./policy.mjs";
import {
  FactoryError,
  factoryManifest,
  importFactory,
  parseModeHeader,
  parseTablesHeader,
  parseVersionHeader,
  readFactoryIdeas,
} from "./factory.mjs";
import {
  corpusManifest,
  deleteCorpusRow,
  exportCorpus,
  importCorpus,
  parseCorpusTablesHeader,
  readCorpusRows,
  searchCorpus,
} from "./corpus.mjs";

const root = "/api/v1/";
const privateHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { ...privateHeaders, ...headers } });
const error = (code, status, headers) => json({ error: code }, status, headers);

async function authorize(request, db) {
  const match = /^Bearer ([a-f0-9]{32})\.([a-f0-9]{64})$/i.exec(
    request.headers.get("Authorization") ?? "",
  );
  if (!match) return null;
  return db
    .prepare(
      "SELECT scope FROM tokens WHERE id = ? AND hash = ? AND revoked_at IS NULL AND expires_at > ?",
    )
    .bind(
      match[1],
      await sha256(new TextEncoder().encode(match[2])),
      Math.floor(Date.now() / 1000),
    )
    .first();
}

async function list(db, url, namespace) {
  const after = url.searchParams.get("after") ?? "";
  const limit = Number(url.searchParams.get("limit") ?? 100);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 500 ||
    after.length > 2048
  ) {
    return error("invalid_pagination", 400);
  }
  const query = namespace
    ? db
        .prepare(
          "SELECT path, sha256, size, media_type, updated_at FROM files WHERE namespace = ? AND path > ? ORDER BY path LIMIT ?",
        )
        .bind(namespace, after, limit + 1)
    : db
        .prepare(
          "SELECT substr(namespace, 10) AS id, MAX(updated_at) AS updated_at FROM files WHERE namespace > ? AND namespace < 'projects0' GROUP BY namespace ORDER BY id LIMIT ?",
        )
        .bind(`projects/${after}`, limit + 1);
  const { results } = await query.all();
  const items = results.slice(0, limit);
  const last = items.at(-1);
  return json({
    items,
    next: results.length > limit ? (last.path ?? last.id) : null,
  });
}

async function file(request, env, namespace, path) {
  const current = await env.DB.prepare(
    "SELECT sha256, size, media_type FROM files WHERE namespace = ? AND path = ?",
  )
    .bind(namespace, path)
    .first();

  if (request.method !== "PUT") {
    if (!current) return error("not_found", 404);
    const key = `sha256/${current.sha256}`;
    const object =
      request.method === "HEAD"
        ? await env.FILES.head(key)
        : await env.FILES.get(key);
    if (!object) return error("object_unavailable", 503);
    return new Response(request.method === "HEAD" ? null : object.body, {
      headers: {
        ...privateHeaders,
        "Content-Type": current.media_type,
        "Content-Length": String(current.size),
        "Content-Disposition": "attachment",
        "X-Content-SHA256": current.sha256,
      },
    });
  }

  const suppliedType = request.headers
    .get("Content-Type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  const mediaType =
    namespace === "assets"
      ? (suppliedType ?? "application/octet-stream")
      : projectMediaType(path);
  if (
    !mediaType ||
    (namespace !== "assets" && /^(image|video)\//.test(suppliedType ?? ""))
  ) {
    return error("unsupported_media_type", 415);
  }
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(mediaType)) {
    return error("invalid_content_type", 400);
  }
  const checksum = request.headers.get("X-Content-SHA256") ?? "";
  if (!/^[a-f0-9]{64}$/.test(checksum)) return error("invalid_checksum", 400);
  const length = request.headers.get("Content-Length") ?? "";
  if (!/^\d+$/.test(length)) return error("length_required", 411);
  const size = Number(length);
  if (size > 25 * 1024 * 1024) return error("file_too_large", 413);
  const body = await request.arrayBuffer();
  if (body.byteLength !== size || (await sha256(body)) !== checksum) {
    return error("checksum_or_size_mismatch", 422);
  }
  const key = `sha256/${checksum}`;
  if (!(await env.FILES.head(key))) await env.FILES.put(key, body);
  await env.DB.prepare(
    `INSERT INTO files (namespace, path, sha256, size, media_type, updated_at) VALUES (?, ?, ?, ?, ?, unixepoch())
     ON CONFLICT (namespace, path) DO UPDATE SET
       sha256 = excluded.sha256, size = excluded.size, media_type = excluded.media_type, updated_at = unixepoch()`,
  )
    .bind(namespace, path, checksum, size, mediaType)
    .run();
  const updatedAt = await env.DB.prepare(
    "SELECT updated_at FROM files WHERE namespace = ? AND path = ?",
  )
    .bind(namespace, path)
    .first();
  return json(
    {
      path,
      sha256: checksum,
      size,
      media_type: mediaType,
      updated_at: updatedAt.updated_at,
    },
    current ? 200 : 201,
  );
}

async function route(request, env) {
  const url = new URL(request.url);
  const method = request.method;
  if (
    url.pathname === "/admin/tokens" ||
    url.pathname.startsWith("/admin/tokens/")
  ) {
    return tokenAdmin(request, env, url.pathname);
  }
  if (url.pathname === "/projects" || url.pathname === "/projects/") {
    return method === "GET"
      ? new Response(projectsPage, {
          headers: {
            ...privateHeaders,
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy":
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; media-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
            "Referrer-Policy": "no-referrer",
          },
        })
      : error("method_not_allowed", 405, { Allow: "GET" });
  }
  if (url.pathname === "/backlog" || url.pathname === "/backlog/") {
    return method === "GET"
      ? new Response(backlogPage, {
          headers: {
            ...privateHeaders,
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy":
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
            "Referrer-Policy": "no-referrer",
          },
        })
      : error("method_not_allowed", 405, { Allow: "GET" });
  }
  if (url.pathname === "/assets" || url.pathname === "/assets/") {
    return method === "GET"
      ? new Response(assetsPage, {
          headers: {
            ...privateHeaders,
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy":
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
            "Referrer-Policy": "no-referrer",
          },
        })
      : error("method_not_allowed", 405, { Allow: "GET" });
  }
  if (!url.pathname.startsWith(root)) return error("not_found", 404);
  if (url.pathname === root || url.pathname === root + "health") {
    return method === "GET"
      ? json({ status: "ok" })
      : error("method_not_allowed", 405, { Allow: "GET" });
  }
  if (url.pathname === root + "openapi.json") {
    return method === "GET"
      ? json(openapi)
      : error("method_not_allowed", 405, { Allow: "GET" });
  }
  const token = await authorize(request, env.DB);
  if (!token)
    return error("unauthorized", 401, { "WWW-Authenticate": "Bearer" });
  if (url.pathname === root + "backlog") {
    if (!["GET", "HEAD", "PUT"].includes(method))
      return error("method_not_allowed", 405, { Allow: "GET, HEAD, PUT" });
    if (method === "PUT" && token.scope !== "write")
      return error("forbidden", 403);
    return file(request, env, "backlog", "backlog.yaml");
  }
  if (url.pathname === root + "factory/schema") {
    if (method !== "GET")
      return error("method_not_allowed", 405, { Allow: "GET" });
    return json(factoryManifest());
  }
  if (url.pathname === root + "factory/ideas") {
    if (method !== "GET")
      return error("method_not_allowed", 405, { Allow: "GET" });
    return json(await readFactoryIdeas(env.DB));
  }
  if (url.pathname === root + "factory/import") {
    if (method !== "PUT")
      return error("method_not_allowed", 405, { Allow: "PUT" });
    if (token.scope !== "write") return error("forbidden", 403);
    try {
      const body = await request.text();
      return json(
        await importFactory(env.DB, body, {
          schemaVersion: parseVersionHeader(
            request.headers.get("X-Factory-Schema-Version"),
          ),
          tables: parseTablesHeader(request.headers.get("X-Factory-Tables")),
          mode: parseModeHeader(request.headers.get("X-Factory-Mode")),
        }),
      );
    } catch (cause) {
      if (cause instanceof FactoryError) return error(cause.code, cause.status);
      throw cause;
    }
  }

  if (url.pathname === root + "corpus/schema") {
    if (method !== "GET")
      return error("method_not_allowed", 405, { Allow: "GET" });
    return json(corpusManifest());
  }
  if (url.pathname === root + "corpus/import") {
    if (method !== "PUT")
      return error("method_not_allowed", 405, { Allow: "PUT" });
    if (token.scope !== "write") return error("forbidden", 403);
    try {
      const body = await request.text();
      return json(
        await importCorpus(env.DB, env.AI, env.VEC, body, {
          tables: parseCorpusTablesHeader(
            request.headers.get("X-Corpus-Tables"),
          ),
          embedAll: request.headers.get("X-Corpus-Embed-All") === "1",
        }),
      );
    } catch (cause) {
      if (cause instanceof FactoryError) return error(cause.code, cause.status);
      throw cause;
    }
  }
  if (url.pathname === root + "corpus/search") {
    if (method !== "POST")
      return error("method_not_allowed", 405, { Allow: "POST" });
    try {
      const body = await request.json();
      return json(
        await searchCorpus(env.DB, env.AI, env.VEC, {
          query: body?.query,
          k: body?.k,
          table: body?.table,
        }),
      );
    } catch (cause) {
      if (cause instanceof FactoryError) return error(cause.code, cause.status);
      throw cause;
    }
  }
  if (url.pathname === root + "corpus/export") {
    if (method !== "GET")
      return error("method_not_allowed", 405, { Allow: "GET" });
    try {
      const tables = url.searchParams.get("tables");
      const { body } = await exportCorpus(env.DB, {
        tables: tables === null ? undefined : parseCorpusTablesHeader(tables),
      });
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "application/x-ndjson" },
      });
    } catch (cause) {
      if (cause instanceof FactoryError) return error(cause.code, cause.status);
      throw cause;
    }
  }
  if (url.pathname === root + "corpus/row") {
    const table = url.searchParams.get("table") ?? undefined;
    const id = url.searchParams.get("id") ?? undefined;
    if (method === "GET") {
      try {
        const rows = await readCorpusRows(env.DB, { table, id });
        if (id !== undefined) {
          return rows.length === 1 ? json(rows[0]) : error("not_found", 404);
        }
        return json({ rows });
      } catch (cause) {
        if (cause instanceof FactoryError)
          return error(cause.code, cause.status);
        throw cause;
      }
    }
    if (method === "PUT") {
      if (token.scope !== "write") return error("forbidden", 403);
      try {
        const body = await request.json();
        const rowTable = body?.table;
        const row = body?.row;
        if (
          typeof rowTable !== "string" ||
          row === null ||
          typeof row !== "object" ||
          typeof row.id !== "string" ||
          row.id === ""
        ) {
          return error("invalid_row", 400);
        }
        const text = `${JSON.stringify({ table: rowTable, row })}\n`;
        return json(
          await importCorpus(env.DB, env.AI, env.VEC, text, {
            tables: [rowTable],
          }),
        );
      } catch (cause) {
        if (cause instanceof FactoryError)
          return error(cause.code, cause.status);
        throw cause;
      }
    }
    if (method === "DELETE") {
      if (token.scope !== "write") return error("forbidden", 403);
      if (table === undefined || id === undefined)
        return error("invalid_params", 400);
      try {
        return json(await deleteCorpusRow(env.DB, env.VEC, { table, id }));
      } catch (cause) {
        if (cause instanceof FactoryError)
          return error(cause.code, cause.status);
        throw cause;
      }
    }
    return error("method_not_allowed", 405, { Allow: "GET, PUT, DELETE" });
  }

  let segments;
  try {
    segments = url.pathname
      .slice(root.length)
      .split("/")
      .map(decodeURIComponent);
  } catch {
    return error("invalid_path", 400);
  }
  if (segments.some((segment) => !validSegment(segment)))
    return error("invalid_path", 400);
  const [kind, project, collection] = segments;
  const isProject = kind === "projects";
  if (kind !== "assets" && !isProject) return error("not_found", 404);
  if (isProject && project && collection !== "files")
    return error("not_found", 404);
  const namespace = isProject
    ? project
      ? `projects/${project}`
      : null
    : "assets";
  const path = segments.slice(isProject ? 3 : 1).join("/");
  if (path.length > 2048 || (project && isProject && project.length > 255))
    return error("invalid_path", 400);
  if (!path) {
    return method === "GET"
      ? list(env.DB, url, namespace)
      : error("method_not_allowed", 405, { Allow: "GET" });
  }
  if (!["GET", "HEAD", "PUT"].includes(method))
    return error("method_not_allowed", 405, { Allow: "GET, HEAD, PUT" });
  if (method === "PUT" && token.scope !== "write")
    return error("forbidden", 403);
  return file(request, env, namespace, path);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (cause) {
      const requestId = crypto.randomUUID();
      const detail =
        cause instanceof Error
          ? `${cause.name}: ${cause.message}`
          : String(cause);
      console.error({ requestId, method: request.method, error: detail });
      return json({ error: "internal_error", requestId }, 500);
    }
  },
};
