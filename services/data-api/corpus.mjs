/**
 * The wst novel corpus's mirror in D1, with semantic search.
 *
 * `~/workspace/wst/novel_harness` snapshots the corpus as a read-only
 * SQLite database (5 tables). The corpus pusher sends its rows here
 * (`PUT /api/v1/corpus/import`), the worker embeds each row with
 * Workers AI (`@cf/baai/bge-m3`, 1024 dims) and upserts the vector into
 * Vectorize (`corpus-index`), and any valid token searches it
 * (`POST /api/v1/corpus/search`).
 *
 * The embedding text is constructed here, on the worker, from the
 * columns each table registers as its `embed` columns — the client
 * never reimplements it. A row carries the sha256 of that text in
 * `content_sha`: a row whose sha did not change between imports is not
 * re-embedded, so a no-op push costs no AI calls at all.
 */

import { FactoryError } from "./factory.mjs";

/** The shape of the mirror itself. */
export const CORPUS_SCHEMA = "corpus/1";

/** The source schema version this mirror implements. */
export const SUPPORTED_SOURCE_SCHEMA_VERSION = 1;

/** The Workers AI model the embeddings come from: 1024 dimensions. */
export const EMBEDDING_MODEL = "@cf/baai/bge-m3";

/**
 * The corpus tables: the D1 table rows land in, the code that prefixes
 * a vector id, their columns (the last two are derived: `content_sha`
 * hashes the embedding text, `embedded_at` records when the vector was
 * written), the columns that name a row, and the columns whose values
 * make up the embedding text, in order.
 */
export const CORPUS_TABLES = {
  character_templates: {
    table: "corpus_character_templates",
    code: "ct",
    columns: [
      "id",
      "idx",
      "title",
      "character_summaries",
      "character_synopses",
      "language_code",
      "source",
      "updated_at",
      "content_sha",
      "embedded_at",
    ],
    key: ["id"],
    embed: ["title", "character_summaries", "character_synopses"],
  },
  writing_patterns: {
    table: "corpus_writing_patterns",
    code: "wp",
    columns: [
      "id",
      "title",
      "description",
      "content",
      "usage_rules",
      "language",
      "source",
      "created_at",
      "content_sha",
      "embedded_at",
    ],
    key: ["id"],
    embed: ["title", "description", "content", "usage_rules"],
  },
  story_lines: {
    table: "corpus_story_lines",
    code: "sl",
    columns: [
      "id",
      "title",
      "description",
      "content",
      "usage_rules",
      "language",
      "source",
      "created_at",
      "content_sha",
      "embedded_at",
    ],
    key: ["id"],
    embed: ["title", "description", "content", "usage_rules"],
  },
  scene_templates: {
    table: "corpus_scene_templates",
    code: "st",
    columns: [
      "id",
      "idx",
      "title",
      "scene_summaries",
      "scene_synopses",
      "language_code",
      "source",
      "updated_at",
      "content_sha",
      "embedded_at",
    ],
    key: ["id"],
    embed: ["title", "scene_summaries", "scene_synopses"],
  },
  prompts: {
    table: "corpus_prompts",
    code: "pr",
    columns: [
      "id",
      "user_id",
      "prompt_key",
      "language",
      "content",
      "is_public",
      "created_at",
      "updated_at",
      "source",
      "content_sha",
      "embedded_at",
    ],
    key: ["id"],
    embed: ["prompt_key", "language", "content"],
  },
};

/** The columns the client sends: everything but the derived pair. */
const sourceColumns = (spec) =>
  spec.columns.filter(
    (column) => column !== "content_sha" && column !== "embedded_at",
  );

/** D1 binds at most this many parameters per statement. */
const MAX_BOUND_PARAMETERS = 100;
/** The bytes one statement may carry, kept well under D1's limits. */
const MAX_BOUND_BYTES = 64 * 1024;

/** The texts sent to the embedding model per call. */
const EMBED_BATCH = 8;

/** The longest embedding text, and the longest snippet returned. */
const MAX_EMBEDDING_CHARS = 8000;
const MAX_SNIPPET_CHARS = 200;

/**
 * The manifest the client reads before it pushes: the source schema
 * version the mirror implements and the tables it mirrors. The embed
 * columns stay server-side: the embedding text is the worker's job.
 * @returns {{schema: string, schemaVersion: number, tables: Object}}
 */
export const corpusManifest = () => ({
  schema: CORPUS_SCHEMA,
  schemaVersion: SUPPORTED_SOURCE_SCHEMA_VERSION,
  tables: Object.fromEntries(
    Object.entries(CORPUS_TABLES).map(([name, spec]) => [
      name,
      {
        table: spec.table,
        columns: sourceColumns(spec),
        key: spec.key,
      },
    ]),
  ),
});

/**
 * The rows of one corpus table as the import payload carries them —
 * source columns only; the derived `content_sha`/`embedded_at` pair
 * stays server-side. An `id` narrows to that row alone.
 * @param {D1Database} db The D1 binding.
 * @param {{table: string, id?: string}} params The table, optional row id.
 * @returns {Promise<Object[]>} The rows, source columns only.
 */
export async function readCorpusRows(db, { table, id }) {
  const spec = CORPUS_TABLES[table];
  if (spec === undefined) throw new FactoryError("unknown_table");
  const columns = sourceColumns(spec);
  const statement =
    id === undefined
      ? db.prepare(`SELECT ${columns.join(", ")} FROM ${spec.table}`)
      : db
          .prepare(
            `SELECT ${columns.join(", ")} FROM ${spec.table} WHERE id = ?`,
          )
          .bind(id);
  const { results } = await statement.all();
  return results;
}

/**
 * The whole corpus (or the declared tables) as NDJSON import lines —
 * the exact shape `corpus/import` accepts, so a read-only client can
 * sync a local mirror by pulling this once per change.
 * @param {D1Database} db The D1 binding.
 * @param {{tables?: string[]}} request The tables, or all when omitted.
 * @returns {Promise<{body: string, counts: Object<string, number>}>}
 */
export async function exportCorpus(db, { tables } = {}) {
  const names = tables ?? Object.keys(CORPUS_TABLES);
  const lines = [];
  const counts = {};
  for (const name of names) {
    const rows = await readCorpusRows(db, { table: name });
    counts[name] = rows.length;
    for (const row of rows) lines.push(JSON.stringify({ table: name, row }));
  }
  return { body: lines.length > 0 ? `${lines.join("\n")}\n` : "", counts };
}

/**
 * Remove one corpus row and its vector. The vector id derives from the
 * row id alone (`code:sha256(id)[0:24]`), so the delete needs no
 * lookup and also clears a vector whose D1 row is already gone — the
 * CRUD contract's delete arm: no row, no embedding, ever.
 * @param {D1Database} db The D1 binding.
 * @param {Vectorize} vec The vector index binding.
 * @param {{table: string, id: string}} params The row to delete.
 * @returns {Promise<{deleted: boolean, vectorId: string}>}
 */
export async function deleteCorpusRow(db, vec, { table, id }) {
  const spec = CORPUS_TABLES[table];
  if (spec === undefined) throw new FactoryError("unknown_table");
  const vectorId = `${spec.code}:${(await sha256Hex(id)).slice(0, 24)}`;
  const result = await db
    .prepare(`DELETE FROM ${spec.table} WHERE id = ?`)
    .bind(id)
    .run();
  await vec.deleteByIds([vectorId]);
  return { deleted: (result?.meta?.changes ?? 0) > 0, vectorId };
}

/**
 * Drop the template structure from a filled markdown template:
 * heading lines ("## 7. 基础信息", "### 7.1 原型与定位") number the
 * form, they do not describe the character; `---` separators are
 * layout. Body bullets keep the signal, so only those lines go.
 * @param {string} text The joined embed columns.
 * @returns {string} The text without heading/separator lines.
 */
function stripTemplateStructure(text) {
  const lines = text
    .split("\n")
    .filter((line) => !/^\s*(#{1,6}\s|-{3,}\s*$)/.test(line));
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** Tables embedded from a filled markdown template that needs
 *  {@link stripTemplateStructure} before hashing and embedding. */
const TEMPLATE_TABLES = new Set(["character_templates"]);

export function embeddingText(table, row) {
  const spec = CORPUS_TABLES[table];
  if (!spec) throw new FactoryError("unknown_table");
  const text = spec.embed
    .map((column) => row[column])
    .filter((value) => typeof value === "string" && value !== "")
    .join("\n\n");
  const cleaned = TEMPLATE_TABLES.has(table)
    ? stripTemplateStructure(text)
    : text;
  return cleaned.slice(0, MAX_EMBEDDING_CHARS);
}

/**
 * The sha256 of a string, as hex — the fingerprint a row's embedding
 * text carries, so an unchanged row skips re-embedding.
 * @param {string} value The string to hash.
 * @returns {Promise<string>} 64 hex characters.
 */
export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * Read the tables an import covers from its header.
 * @param {string|null} header The `X-Corpus-Tables` header.
 * @returns {string[]} The registered table names the import carries.
 */
export function parseCorpusTablesHeader(header) {
  if (!header) throw new FactoryError("missing_tables");
  const names = header
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length === 0) throw new FactoryError("missing_tables");
  for (const name of names) {
    if (!Object.hasOwn(CORPUS_TABLES, name))
      throw new FactoryError("unknown_table");
  }
  return names;
}

/**
 * Group an NDJSON import body by table. Each line is one row:
 * `{"table": "...", "row": {...}}` — the source columns only; the
 * worker derives `content_sha` and `embedded_at` itself.
 * @param {string} body The request body.
 * @param {string[]} tables The tables the import declares it carries.
 * @returns {Object<string, Object[]>} The rows of each table.
 */
export function parseCorpusImportBody(body, tables) {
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
    if (typeof table !== "string" || !Object.hasOwn(CORPUS_TABLES, table))
      throw new FactoryError("unknown_table");
    if (!tables.includes(table)) throw new FactoryError("table_not_declared");
    if (row === null || typeof row !== "object" || Array.isArray(row))
      throw new FactoryError("invalid_row");
    for (const column of sourceColumns(CORPUS_TABLES[table])) {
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
    // The column set is the source columns exactly: the derived pair
    // (`content_sha`, `embedded_at`) is the worker's to compute, and
    // anything else the registry never heard of.
    const allowed = sourceColumns(CORPUS_TABLES[table]);
    for (const column of Object.keys(row)) {
      if (!allowed.includes(column)) throw new FactoryError("unknown_column");
    }
    (rows[table] ??= []).push(row);
  }
  return rows;
}

/** Split rows into chunks that respect D1's per-statement parameter and
 *  byte caps. A row larger than the byte cap gets a chunk of its own. */
function rowChunks(columns, rows) {
  const perStatement = Math.max(
    1,
    Math.floor(MAX_BOUND_PARAMETERS / columns.length),
  );
  const chunks = [];
  let chunk = [];
  let bytes = 0;
  for (const row of rows) {
    const size = columns.reduce(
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

/**
 * Import a corpus payload: upsert every row, embed the rows whose
 * embedding text changed, and record the import. A row the payload
 * carries with the same `content_sha` as the stored one keeps its
 * vector and its `embedded_at` untouched, so an unchanged corpus costs
 * no AI calls.
 * @param {D1Database} db The D1 binding.
 * @param {Ai} ai The Workers AI binding.
 * @param {Vectorize} vec The Vectorize index binding.
 * @param {string} body The NDJSON request body.
 * @param {{tables: string[]}} request The tables the import covers.
 * @returns {Promise<{counts: Object<string, number>, embedded: Object<string, number>, importedAt: string}>}
 */
export async function importCorpus(db, ai, vec, body, request) {
  const rows = parseCorpusImportBody(body, request.tables);
  const counts = {};
  const embedded = {};
  const importedAt = new Date().toISOString();
  for (const name of request.tables) {
    const spec = CORPUS_TABLES[name];
    const tableRows = rows[name] ?? [];
    counts[name] = tableRows.length;
    embedded[name] = 0;
    if (tableRows.length === 0) continue;

    // The stored fingerprints, read before the upsert so the diff is
    // against what the mirror actually holds: a row the payload omits
    // must not suppress an embed, and a fresh row (no stored sha, or
    // none at all) always needs one.
    const stored = new Map(
      (
        await db.prepare(`SELECT id, content_sha FROM ${spec.table}`).all()
      ).results.map((row) => [row.id, row.content_sha]),
    );

    const writeColumns = [...sourceColumns(spec), "content_sha"];
    const withSha = [];
    for (const row of tableRows) {
      const text = embeddingText(name, row);
      withSha.push({ ...row, content_sha: await sha256Hex(text) });
    }

    const setClause = writeColumns
      .filter((column) => !spec.key.includes(column))
      .map((column) => `${column} = excluded.${column}`)
      .join(", ");
    const statements = rowChunks(writeColumns, withSha).map((chunk) =>
      db
        .prepare(
          `INSERT INTO ${spec.table} (${writeColumns.join(",")}) VALUES ${chunk
            .map(() => `(${writeColumns.map(() => "?").join(",")})`)
            .join(
              ",",
            )} ON CONFLICT (${spec.key.join(", ")}) DO UPDATE SET ${setClause}`,
        )
        .bind(
          ...chunk.flatMap((row) => writeColumns.map((column) => row[column])),
        ),
    );
    await db.batch(statements);

    // Embed only what changed, in batches the model call can carry.
    // embedAll is the repair path: re-embed every row the payload
    // carries, so vectors upserted before a metadata index was created
    // end up indexed.
    const changed = withSha.filter(
      (row) =>
        request.embedAll === true || stored.get(row.id) !== row.content_sha,
    );
    for (let i = 0; i < changed.length; i += EMBED_BATCH) {
      const batch = changed.slice(i, i + EMBED_BATCH);
      const { data } = await ai.run(EMBEDDING_MODEL, {
        text: batch.map((row) => embeddingText(name, row)),
      });
      await vec.upsert(
        await Promise.all(
          batch.map(async (row, index) => ({
            id: `${spec.code}:${(await sha256Hex(row.id)).slice(0, 24)}`,
            values: Array.from(data[index], Number),
            metadata: {
              table: name,
              id: row.id,
              title: String(row.title ?? row.prompt_key ?? "").slice(
                0,
                MAX_SNIPPET_CHARS,
              ),
            },
          })),
        ),
      );
    }
    embedded[name] = changed.length;

    // Stamped after the vectors are in, so `embedded_at` never claims
    // an embedding that is not queryable yet.
    if (changed.length > 0) {
      await db.batch(
        changed.map((row) =>
          db
            .prepare(`UPDATE ${spec.table} SET embedded_at = ? WHERE id = ?`)
            .bind(importedAt, row.id),
        ),
      );
    }
  }
  await db.batch([
    db
      .prepare(
        `INSERT INTO corpus_mirror (id, schema_version, imported_at, counts, embedded)
         VALUES (1, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           schema_version = excluded.schema_version,
           imported_at = excluded.imported_at,
           counts = excluded.counts,
           embedded = excluded.embedded`,
      )
      .bind(
        SUPPORTED_SOURCE_SCHEMA_VERSION,
        importedAt,
        JSON.stringify(counts),
        JSON.stringify(embedded),
      ),
  ]);
  return { counts, embedded, importedAt };
}

/**
 * Semantic search over the corpus: embed the query, take Vectorize's
 * nearest neighbors, and render a snippet for each hit from the stored
 * row's own embedding text.
 * @param {D1Database} db The D1 binding.
 * @param {Ai} ai The Workers AI binding.
 * @param {Vectorize} vec The Vectorize index binding.
 * @param {{query: string, k?: number, table?: string}} search What to
 *   look for, how many hits (1–25, default 8), and optionally the one
 *   registered table to search.
 * @returns {Promise<{matches: Object[]}>} Vectorize's order, best
 *   score first.
 */
export async function searchCorpus(db, ai, vec, { query, k = 8, table }) {
  if (typeof query !== "string" || query.trim() === "")
    throw new FactoryError("invalid_query");
  if (!Number.isInteger(k) || k < 1 || k > 25)
    throw new FactoryError("invalid_k");
  if (table !== undefined && !Object.hasOwn(CORPUS_TABLES, table))
    throw new FactoryError("unknown_table");

  const raw = await ai.run(EMBEDDING_MODEL, { text: [query] });
  // The AI binding hands vectors back as typed-array-ish values; the
  // Vectorize query path needs a plain number array — a typed array
  // serializes to zero dimensions.
  const vector = Array.from(raw.data[0], Number);
  // The binding's signature: the query vector first, the options second.
  const { matches } = await vec.query(vector, {
    topK: k,
    returnMetadata: "all",
    filter: table ? { table: { $eq: table } } : undefined,
  });

  // One read per hit table, whatever the index interleaves: each row's
  // snippet is its own embedding text, truncated for display.
  const byTable = new Map();
  for (const match of matches) {
    const name = match.metadata.table;
    (byTable.get(name) ?? byTable.set(name, []).get(name)).push(match);
  }
  const snippets = new Map();
  for (const [name, hits] of byTable) {
    const spec = CORPUS_TABLES[name];
    const rows = await db
      .prepare(
        `SELECT ${spec.key[0]}, ${spec.embed.join(", ")} FROM ${spec.table} WHERE id IN (${hits
          .map(() => "?")
          .join(",")})`,
      )
      .bind(...hits.map((hit) => hit.metadata.id))
      .all();
    for (const row of rows.results) {
      snippets.set(
        `${name}:${row[spec.key[0]]}`,
        embeddingText(name, row).slice(0, MAX_SNIPPET_CHARS),
      );
    }
  }

  return {
    matches: matches.map((match) => ({
      table: match.metadata.table,
      id: match.metadata.id,
      score: match.score,
      title: match.metadata.title,
      snippet:
        snippets.get(`${match.metadata.table}:${match.metadata.id}`) ?? "",
    })),
  };
}
