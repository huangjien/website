/**
 * The factory database's mirror in D1.
 *
 * `data/factory.db` in the AI Video Factory repo is the authority. The
 * factory pushes its rows here (`PUT /api/v1/factory/import`), and the
 * website reads them (`GET /api/v1/factory/ideas`). The mirror keeps the
 * source's column names, so a recipe from
 * `docs/factory-db-reference.md` reads the same way against D1 — with the
 * `factory_` prefix on the table names.
 *
 * The mirror holds a snapshot, not a live view: an import replaces the
 * tables it carries and records when it landed. The site reads that
 * timestamp and refuses a mirror written by a newer factory than it
 * understands.
 */

/** The shape of the mirror itself. */
export const FACTORY_SCHEMA = "factory/1";

/** The source schema version this mirror implements. A factory whose
 *  database is newer than this cannot be mirrored: the shape may differ. */
export const SUPPORTED_SOURCE_SCHEMA_VERSION = 3;

/**
 * The mirrored tables: the source table they come from, the D1 table they
 * land in, their columns, and the columns that name a row.
 */
export const MIRRORED_TABLES = {
  ideas: {
    source: "ideas",
    table: "factory_ideas",
    columns: [
      "id",
      "ordinal",
      "topic",
      "status",
      "project",
      "source",
      "created",
      "judge_score",
      "judge_rank",
      "judge_eligible",
      "judged_at",
      "payload",
    ],
    key: ["id"],
  },
  links: {
    source: "links",
    table: "factory_links",
    columns: ["idea_id", "lane", "url", "platform", "video_id"],
    key: ["idea_id", "lane"],
  },
};

/** D1 binds at most this many parameters per statement. */
const MAX_BOUND_PARAMETERS = 100;
/** The bytes one statement may carry, kept well under D1's limits. */
const MAX_BOUND_BYTES = 64 * 1024;

/** A rejected request: the code the API answers with, and its status. */
export class FactoryError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

/**
 * The manifest the factory reads before it pushes: the source schema
 * version the mirror implements and the tables it mirrors.
 * @returns {{schema: string, schemaVersion: number, tables: Object}}
 */
export const factoryManifest = () => ({
  schema: FACTORY_SCHEMA,
  schemaVersion: SUPPORTED_SOURCE_SCHEMA_VERSION,
  tables: Object.fromEntries(
    Object.entries(MIRRORED_TABLES).map(([name, spec]) => [
      name,
      {
        source: spec.source,
        table: spec.table,
        columns: spec.columns,
        key: spec.key,
      },
    ]),
  ),
});

/**
 * Read the tables an import covers from its header.
 * @param {string|null} header The `X-Factory-Tables` header.
 * @returns {string[]} The mirrored table names the import carries.
 */
export function parseTablesHeader(header) {
  if (!header) throw new FactoryError("missing_tables");
  const names = header
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length === 0) throw new FactoryError("missing_tables");
  for (const name of names) {
    if (!Object.hasOwn(MIRRORED_TABLES, name))
      throw new FactoryError("unknown_table");
  }
  return names;
}

/**
 * Read the source schema version an import was written by.
 * @param {string|null} header The `X-Factory-Schema-Version` header.
 * @returns {number} The version.
 */
export function parseVersionHeader(header) {
  // A missing or empty header parses as 0, which would silently accept
  // an import whose version was never declared.
  const version =
    typeof header === "string" && header.trim() !== ""
      ? Number(header.trim())
      : NaN;
  if (!Number.isInteger(version))
    throw new FactoryError("invalid_schema_version");
  if (version > SUPPORTED_SOURCE_SCHEMA_VERSION)
    throw new FactoryError("unsupported_schema_version", 409);
  return version;
}

/**
 * Group an NDJSON import body by table. Each line is one row:
 * `{"table": "...", "row": {...}}` — the shape `video db export --jsonl`
 * writes.
 * @param {string} body The request body.
 * @param {string[]} tables The tables the import declares it carries.
 * @returns {Object<string, Object[]>} The rows of each table.
 */
export function parseImportBody(body, tables) {
  const rows = {};
  for (const line of body.split("\n")) {
    if (!line.trim()) continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new FactoryError("invalid_json");
    }
    const table = parsed?.table;
    const row = parsed?.row;
    if (typeof table !== "string" || !Object.hasOwn(MIRRORED_TABLES, table))
      throw new FactoryError("unknown_table");
    if (!tables.includes(table)) throw new FactoryError("table_not_declared");
    if (row === null || typeof row !== "object" || Array.isArray(row))
      throw new FactoryError("invalid_row");
    for (const column of MIRRORED_TABLES[table].columns) {
      if (!Object.hasOwn(row, column)) throw new FactoryError("missing_column");
      const value = row[column];
      if (
        value !== null &&
        typeof value !== "string" &&
        typeof value !== "number"
      ) {
        throw new FactoryError("invalid_value");
      }
    }
    for (const column of Object.keys(row)) {
      if (!MIRRORED_TABLES[table].columns.includes(column))
        throw new FactoryError("unknown_column");
    }
    (rows[table] ??= []).push(row);
  }
  return rows;
}

/** Split rows into chunks that respect D1's per-statement parameter and
 *  byte caps. A row larger than the byte cap gets a chunk of its own. */
function rowChunks(spec, rows) {
  const perStatement = Math.max(
    1,
    Math.floor(MAX_BOUND_PARAMETERS / spec.columns.length),
  );
  const chunks = [];
  let chunk = [];
  let bytes = 0;
  for (const row of rows) {
    const size = spec.columns.reduce(
      (total, column) => total + String(row[column] ?? "").length + 1,
      0,
    );
    if (
      chunk.length >= perStatement ||
      (chunk.length > 0 && bytes + size > MAX_BOUND_BYTES)
    ) {
      chunks.push(chunk);
      chunk = [];
      bytes = 0;
    }
    chunk.push(row);
    bytes += size;
  }
  if (chunk.length > 0) chunks.push(chunk);
  return chunks;
}

/** The values of one chunk as an inline multi-row VALUES list, bound. */
function chunkStatement(db, spec, chunk) {
  const placeholders = chunk
    .map(() => `(${spec.columns.map(() => "?").join(",")})`)
    .join(",");
  const bound = chunk.flatMap((row) =>
    spec.columns.map((column) => row[column]),
  );
  return db
    .prepare(
      `INSERT INTO ${spec.table} (${spec.columns.join(",")}) VALUES ${placeholders}`,
    )
    .bind(...bound);
}

/**
 * The statements that write one table's rows for a full-swap import: a
 * delete of what the table holds, then the inserts of the rows the
 * payload carries. Both run in one transaction, so the table converges
 * on the payload exactly as `video db import` converges the database on
 * the files on disk.
 * @param {D1Database} db The D1 binding.
 * @param {Object} spec The table's registry entry.
 * @param {Object[]} rows The rows the payload carries.
 * @returns {D1PreparedStatement[]} The statements, in order.
 */
export function buildTableStatements(db, spec, rows) {
  const statements = [db.prepare(`DELETE FROM ${spec.table}`)];
  for (const chunk of rowChunks(spec, rows)) {
    statements.push(chunkStatement(db, spec, chunk));
  }
  return statements;
}

/**
 * The statements that write one table's rows for a merge import: upserts
 * only — a row the payload carries is written, a row it omits is left
 * alone. This is what keeps a pipeline mutation from rewriting the whole
 * table in D1: the factory diffs its rows locally and sends only the
 * changed ones. Rows are never deleted here; the source store retires
 * ideas through their status, and a rebuild uses the full-swap path.
 * @param {D1Database} db The D1 binding.
 * @param {Object} spec The table's registry entry.
 * @param {Object[]} rows The rows the payload carries.
 * @returns {D1PreparedStatement[]} The statements, in order.
 */
export function buildMergeStatements(db, spec, rows) {
  const setClause = spec.columns
    .filter((column) => !spec.key.includes(column))
    .map((column) => `${column} = excluded.${column}`)
    .join(", ");
  const statements = [];
  for (const chunk of rowChunks(spec, rows)) {
    statements.push(
      db
        .prepare(
          `INSERT INTO ${spec.table} (${spec.columns.join(",")}) VALUES ${chunk
            .map(() => `(${spec.columns.map(() => "?").join(",")})`)
            .join(
              ",",
            )} ON CONFLICT (${spec.key.join(", ")}) DO UPDATE SET ${setClause}`,
        )
        .bind(
          ...chunk.flatMap((row) => spec.columns.map((column) => row[column])),
        ),
    );
  }
  return statements;
}

/**
 * Read the import mode from its header: `full` (the default, a
 * snapshot swap of every declared table) or `merge` (upsert the rows
 * the body carries, touch nothing else).
 * @param {string|null} header The `X-Factory-Mode` header.
 * @returns {"full"|"merge"} The import mode.
 */
export function parseModeHeader(header) {
  const mode = (header ?? "").trim();
  if (mode === "") return "full";
  if (mode === "merge" || mode === "full") return mode;
  throw new FactoryError("invalid_mode");
}

/**
 * Import a payload: every table it covers converges on the rows it
 * carries, and the import is recorded.
 * @param {D1Database} db The D1 binding.
 * @param {string} body The NDJSON request body.
 * @param {{schemaVersion: number, tables: string[]}} request What the
 *   import declares: the source schema version and the tables it covers.
 * @returns {Promise<{schemaVersion: number, counts: Object<string, number>, importedAt: string}>}
 */
export async function importFactory(db, body, request) {
  const rows = parseImportBody(body, request.tables);
  const counts = {};
  const importedAt = new Date().toISOString();
  const merge = request.mode === "merge";
  for (const name of request.tables) {
    const spec = MIRRORED_TABLES[name];
    const tableRows = rows[name] ?? [];
    counts[name] = tableRows.length;
    // One table per transaction: a failed table leaves the others whole.
    const statements = merge
      ? buildMergeStatements(db, spec, tableRows)
      : buildTableStatements(db, spec, tableRows);
    // A merge that carries no rows for a table has nothing to converge;
    // a full swap still runs, because its delete is the point.
    if (statements.length > 0) await db.batch(statements);
  }
  // The mirror state is written last: a mirror that claims an import it
  // did not finish is worse than one that claims the older import.
  await db.batch([
    db
      .prepare(
        `INSERT INTO factory_mirror (id, schema_version, imported_at, counts)
         VALUES (1, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           schema_version = excluded.schema_version,
           imported_at = excluded.imported_at,
           counts = excluded.counts`,
      )
      .bind(request.schemaVersion, importedAt, JSON.stringify(counts)),
  ]);
  return { schemaVersion: request.schemaVersion, counts, importedAt };
}

/**
 * Read the mirror: the ideas and their links, with the state of the
 * import that wrote them.
 * @param {D1Database} db The D1 binding.
 * @returns {Promise<{schemaVersion: number|null, importedAt: string|null, ideas: Object[]}>}
 */
export async function readFactoryIdeas(db) {
  const [{ results: mirror }, { results: ideas }, { results: links }] =
    await Promise.all([
      db
        .prepare(
          "SELECT schema_version, imported_at FROM factory_mirror WHERE id = 1",
        )
        .all(),
      db
        .prepare(
          `SELECT id, ordinal, topic, status, project, source, created,
                  judge_score, judge_rank, judge_eligible, judged_at, payload
           FROM factory_ideas ORDER BY ordinal, id`,
        )
        .all(),
      db
        .prepare(
          `SELECT idea_id, lane, url, platform, video_id
           FROM factory_links ORDER BY idea_id, lane`,
        )
        .all(),
    ]);

  const linksByIdea = new Map();
  for (const link of links) {
    const list = linksByIdea.get(link.idea_id) ?? [];
    list.push({
      lane: link.lane,
      url: link.url,
      platform: link.platform,
      videoId: link.video_id,
    });
    linksByIdea.set(link.idea_id, list);
  }

  const state = mirror[0] ?? null;
  return {
    schemaVersion: state ? state.schema_version : null,
    importedAt: state ? state.imported_at : null,
    ideas: ideas.map((idea) => ({
      id: idea.id,
      ordinal: idea.ordinal,
      topic: idea.topic,
      status: idea.status,
      project: idea.project,
      source: idea.source,
      created: idea.created,
      judgeScore: idea.judge_score,
      judgeRank: idea.judge_rank,
      judgeEligible: idea.judge_eligible,
      judgedAt: idea.judged_at,
      payload: idea.payload,
      links: linksByIdea.get(idea.id) ?? [],
    })),
  };
}
