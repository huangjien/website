import { expect, test } from "vitest";

import {
  EMBEDDING_MODEL,
  corpusManifest,
  deleteCorpusRow,
  embeddingText,
  exportCorpus,
  importCorpus,
  parseCorpusImportBody,
  parseCorpusTablesHeader,
  readCorpusRows,
  searchCorpus,
  sha256Hex,
} from "../services/data-api/corpus.mjs";

// ── row reads, export, delete (the CRUD read/delete arms) ──────────────

test("readCorpusRows returns source columns only, keyed or whole-table", async () => {
  const db = fakeDb();
  const body = ndjson("writing_patterns", [
    patternRow(),
    patternRow({ id: "wp-2" }),
  ]);
  await importCorpus(db, fakeAi(), fakeVec(), body, {
    tables: ["writing_patterns"],
  });
  const one = await readCorpusRows(db, {
    table: "writing_patterns",
    id: "wp-2",
  });
  expect(one).toHaveLength(1);
  expect(one[0].id).toBe("wp-2");
  expect(one[0].content_sha).toBeUndefined();
  expect(one[0].embedded_at).toBeUndefined();
  const all = await readCorpusRows(db, { table: "writing_patterns" });
  expect(all.map((row) => row.id)).toEqual(["wp-1", "wp-2"]);
  try {
    await readCorpusRows(db, { table: "nope" });
    expect.unreachable();
  } catch (cause) {
    expect(cause.code).toBe("unknown_table");
  }
});

test("exportCorpus emits NDJSON that imports back into a fresh mirror, which then embeds once", async () => {
  const db = fakeDb();
  const body = `${ndjson("writing_patterns", [patternRow()])}\n${ndjson(
    "prompts",
    [
      {
        id: "pr-1",
        user_id: "u",
        prompt_key: "k",
        language: "en",
        content: "c",
        is_public: 1,
        created_at: "t",
        updated_at: "t",
        source: "wst",
      },
    ],
  )}`;
  await importCorpus(db, fakeAi(), fakeVec(), body, {
    tables: ["writing_patterns", "prompts"],
  });
  const { body: exported, counts } = await exportCorpus(db);
  expect(counts.writing_patterns).toBe(1);
  expect(counts.prompts).toBe(1);
  expect(exported).toContain('"table":"writing_patterns"');

  const fresh = fakeDb();
  const result = await importCorpus(fresh, fakeAi(), fakeVec(), exported, {
    tables: ["writing_patterns", "prompts"],
  });
  // A fresh mirror holds no stored hashes, so every row embeds once —
  // the vectors must exist for search to find anything.
  expect(result.embedded).toEqual({ writing_patterns: 1, prompts: 1 });
  expect(fresh.rows("corpus_writing_patterns")[0].id).toBe("wp-1");
});

test("embeddingText strips template structure for character_templates only", async () => {
  const noisy = {
    id: "ct-x",
    title: "贾雨村",
    character_summaries:
      "贾雨村 - [投机型求生者]\n---\n## 7. 基础信息\n\n### 7.1 原型与定位\n- 投机型官僚\n- 机会主义者",
  };
  const cleaned = embeddingText("character_templates", noisy);
  expect(cleaned).not.toMatch(/基础信息|^\s*---/m);
  expect(cleaned).toContain("投机型官僚");
  expect(cleaned).toContain("贾雨村 - [投机型求生者]");
  // Same row for another table: no stripping applied.
  const untouched = embeddingText("scene_templates", {
    id: "st-x",
    scene_synopses: noisy.character_summaries,
  });
  expect(untouched).toContain("## 7. 基础信息");
});

test("deleteCorpusRow removes the row and its vector; missing rows still clear vectors", async () => {
  const db = fakeDb();
  const vec = fakeVec();
  await importCorpus(
    db,
    fakeAi(),
    vec,
    ndjson("writing_patterns", [patternRow()]),
    {
      tables: ["writing_patterns"],
    },
  );
  const vectorId = vec.upserts[0].id;
  const result = await deleteCorpusRow(db, vec, {
    table: "writing_patterns",
    id: "wp-1",
  });
  expect(result.deleted).toBe(true);
  expect(result.vectorId).toBe(vectorId);
  expect(db.rows("corpus_writing_patterns")).toHaveLength(0);
  expect(vec.deletes).toEqual([vectorId]);

  // Idempotent delete: row gone, vector id still cleared.
  const again = await deleteCorpusRow(db, vec, {
    table: "writing_patterns",
    id: "wp-1",
  });
  expect(again.deleted).toBe(false);
  expect(vec.deletes).toHaveLength(2);
  try {
    await deleteCorpusRow(db, vec, { table: "nope", id: "x" });
    expect.unreachable();
  } catch (cause) {
    expect(cause.code).toBe("unknown_table");
  }
});

// ── the manifest ───────────────────────────────────────────────────────

test("the manifest lists the corpus tables with their source columns", () => {
  const manifest = corpusManifest();
  expect(manifest.schema).toBe("corpus/1");
  expect(manifest.schemaVersion).toBe(1);
  expect(Object.keys(manifest.tables)).toEqual([
    "character_templates",
    "writing_patterns",
    "story_lines",
    "scene_templates",
    "prompts",
  ]);
  const patterns = manifest.tables.writing_patterns;
  expect(patterns.table).toBe("corpus_writing_patterns");
  expect(patterns.key).toEqual(["id"]);
  // The derived pair stays server-side: the client sends source columns.
  expect(patterns.columns).not.toContain("content_sha");
  expect(patterns.columns).not.toContain("embedded_at");
  expect(Object.hasOwn(patterns, "embed")).toBe(false);
});

// ── embeddingText ──────────────────────────────────────────────────────

test("embedding text joins the embed columns in registry order", () => {
  expect(
    embeddingText("writing_patterns", {
      title: "Hook first",
      description: null,
      content: "Open on motion.",
      usage_rules: "",
    }),
  ).toBe("Hook first\n\nOpen on motion.");
});

test("embedding text for prompts leads with key and language", () => {
  expect(
    embeddingText("prompts", {
      prompt_key: "cold_open",
      language: "zh",
      content: "三秒内给冲突。",
    }),
  ).toBe("cold_open\n\nzh\n\n三秒内给冲突。");
});

test("embedding text is truncated to 8000 characters", () => {
  const text = embeddingText("story_lines", {
    title: null,
    description: null,
    content: "x".repeat(9000),
    usage_rules: null,
  });
  expect(text.length).toBe(8000);
});

test("an unregistered table has no embedding text", () => {
  expect(() => embeddingText("ideas", { title: "x" })).toThrow("unknown_table");
});

// ── headers and bodies ─────────────────────────────────────────────────

test("tables header: declared tables are checked against the registry", () => {
  expect(parseCorpusTablesHeader(" prompts , writing_patterns ")).toEqual([
    "prompts",
    "writing_patterns",
  ]);
  expect(() => parseCorpusTablesHeader(null)).toThrow("missing_tables");
  expect(() => parseCorpusTablesHeader("  ")).toThrow("missing_tables");
  expect(() => parseCorpusTablesHeader("ideas")).toThrow("unknown_table");
});

test("import body: rows are grouped and validated against the registry", () => {
  const promptRow = (overrides = {}) => ({
    id: "p1",
    user_id: "u",
    prompt_key: "k",
    language: "zh",
    content: "c",
    is_public: 1,
    created_at: "2026-08-07",
    updated_at: null,
    source: "wst",
    ...overrides,
  });
  const body = [
    JSON.stringify({
      table: "prompts",
      row: promptRow({ id: "p1", content: "" }),
    }),
    "",
    JSON.stringify({
      table: "prompts",
      row: promptRow({ id: "p2", prompt_key: "k2", user_id: null }),
    }),
  ].join("\n");
  const rows = parseCorpusImportBody(body, ["prompts"]);
  expect(rows.prompts.map((row) => row.id)).toEqual(["p1", "p2"]);

  const full = {
    id: "p3",
    user_id: "u",
    prompt_key: "k",
    language: "zh",
    content: "c",
    is_public: 0,
    created_at: null,
    updated_at: null,
    source: "wst",
  };
  expect(() =>
    parseCorpusImportBody(JSON.stringify({ table: "prompts", row: full }), [
      "prompts",
    ]),
  ).not.toThrow();
  // The client sends source columns only: the derived pair is refused.
  expect(() =>
    parseCorpusImportBody(
      JSON.stringify({ table: "prompts", row: { ...full, content_sha: "x" } }),
      ["prompts"],
    ),
  ).toThrow("unknown_column");
  expect(() =>
    parseCorpusImportBody(JSON.stringify({ table: "prompts", row: {} }), [
      "prompts",
    ]),
  ).toThrow("missing_column");
  expect(() =>
    parseCorpusImportBody(
      JSON.stringify({ table: "prompts", row: { ...full, id: ["x"] } }),
      ["prompts"],
    ),
  ).toThrow("invalid_value");
  expect(() =>
    parseCorpusImportBody(
      JSON.stringify({ table: "prompts", row: { ...full, extra: 1 } }),
      ["prompts"],
    ),
  ).toThrow("unknown_column");
  expect(() =>
    parseCorpusImportBody(JSON.stringify({ table: "ideas", row: full }), [
      "prompts",
    ]),
  ).toThrow("unknown_table");
  expect(() =>
    parseCorpusImportBody(
      JSON.stringify({
        table: "scene_templates",
        row: {
          id: "s1",
          idx: 0,
          title: "t",
          scene_summaries: null,
          scene_synopses: null,
          language_code: "zh",
          source: "wst",
          updated_at: null,
        },
      }),
      ["prompts"],
    ),
  ).toThrow("table_not_declared");
  expect(() => parseCorpusImportBody("{oops", ["prompts"])).toThrow(
    "invalid_json",
  );
});

// ── fakes ──────────────────────────────────────────────────────────────

/** A tiny deterministic embedding: the text hashed into a 4-dim vector. */
function vectorFor(text) {
  return [0, 1, 2, 3].map(
    (i) => ((text.charCodeAt(i % text.length) ?? i) % 17) / 17,
  );
}

/** A D1 stub: keeps rows per table, records every batched statement. */
function fakeDb() {
  const tables = new Map(); // D1 table → Map(id → row object)
  const batches = [];
  const mirror = [];
  const deletions = [];
  const table = (name) => {
    if (!tables.has(name)) tables.set(name, new Map());
    return tables.get(name);
  };

  function apply(sql, args) {
    let match = /^INSERT INTO (\w+) \(([^)]*)\) VALUES/.exec(sql);
    if (match) {
      const columns = match[2].split(",").map((c) => c.trim());
      const width = columns.length;
      const conflict = sql.includes("ON CONFLICT");
      for (let i = 0; i < args.length; i += width) {
        const row = Object.fromEntries(
          columns.map((column, j) => [column, args[i + j]]),
        );
        if (conflict || !table(match[1]).has(row.id)) {
          table(match[1]).set(row.id, {
            ...table(match[1]).get(row.id),
            ...row,
          });
        }
      }
      return;
    }
    match = /^UPDATE (\w+) SET embedded_at = \? WHERE id = \?$/.exec(sql);
    if (match) {
      const existing = table(match[1]).get(args[1]) ?? {};
      table(match[1]).set(args[1], { ...existing, embedded_at: args[0] });
      return;
    }
    if (sql.startsWith("INSERT INTO corpus_mirror")) {
      mirror.push(args);
    }
  }

  return {
    batches,
    deletions,
    mirror,
    rows(name) {
      return [...table(name).values()];
    },
    prepare(sql) {
      const statement = {
        sql,
        args: [],
        bind(...args) {
          this.args = args;
          return this;
        },
        async all() {
          const shas = /^SELECT id, content_sha FROM (\w+)$/.exec(sql);
          if (shas) {
            return {
              results: [...table(shas[1]).values()].map((row) => ({
                id: row.id,
                content_sha: row.content_sha,
              })),
            };
          }
          // A search read: `SELECT id, <embed columns> … WHERE id IN (…)`.
          const snippet =
            /^SELECT [^*]+? FROM (\w+) WHERE id IN \(([^)]*)\)$/.exec(sql);
          if (snippet) {
            const columns = sql
              .slice("SELECT ".length, sql.indexOf(" FROM "))
              .split(", ");
            const ids = statement.args;
            return {
              results: [...table(snippet[1]).values()]
                .filter((row) => ids.includes(row.id))
                .map((row) =>
                  Object.fromEntries(
                    columns.map((column) => [column, row[column]]),
                  ),
                ),
            };
          }
          // A corpus read/export: `SELECT <columns> FROM t [WHERE id = ?]`.
          const corpusRead =
            /^SELECT ([^*]+?) FROM (\w+)( WHERE id = \?)?$/.exec(sql);
          if (!corpusRead) throw new Error(`unexpected read: ${sql}`);
          const columns = corpusRead[1].split(", ");
          const pool = [...table(corpusRead[2]).values()];
          const results = (
            corpusRead[3]
              ? pool.filter((row) => row.id === statement.args[0])
              : pool
          ).map((row) =>
            Object.fromEntries(columns.map((column) => [column, row[column]])),
          );
          return { results };
        },
        async first() {
          throw new Error(`unexpected first: ${sql}`);
        },
        async run() {
          const del = /^DELETE FROM (\w+) WHERE id = \?$/.exec(sql);
          if (!del) throw new Error(`unexpected run: ${sql}`);
          const existed = table(del[1]).delete(statement.args[0]);
          deletions.push({ table: del[1], id: statement.args[0] });
          return { meta: { changes: existed ? 1 : 0 } };
        },
      };
      return statement;
    },
    async batch(statements) {
      batches.push(statements.map((statement) => statement.sql));
      for (const statement of statements) apply(statement.sql, statement.args);
    },
  };
}

function fakeAi() {
  const calls = [];
  return {
    calls,
    texts() {
      return calls.flatMap((call) => call.text);
    },
    async run(model, { text }) {
      expect(model).toBe(EMBEDDING_MODEL);
      calls.push({ text });
      return { data: text.map(vectorFor) };
    },
  };
}

function fakeVec() {
  return {
    upserts: [],
    queries: [],
    deletes: [],
    async upsert(vectors) {
      this.upserts.push(...vectors);
    },
    async query(vector, options) {
      this.queries.push({ vector, ...options });
      return { matches: this.canned ?? [] };
    },
    async deleteByIds(ids) {
      this.deletes.push(...ids);
      return ids;
    },
  };
}

/** One writing pattern, with every source column. */
function patternRow(overrides = {}) {
  return {
    id: "wp-1",
    title: "Hook first",
    description: "Grab attention.",
    content: "Open on motion, never on talk.",
    usage_rules: "Use once per script.",
    language: "en",
    source: "wst",
    created_at: "2026-08-07",
    ...overrides,
  };
}

const ndjson = (table, rows) =>
  rows.map((row) => JSON.stringify({ table, row })).join("\n");

// ── importCorpus ───────────────────────────────────────────────────────

test("a first import writes every row and embeds all of it", async () => {
  const db = fakeDb();
  const ai = fakeAi();
  const vec = fakeVec();
  const rows = [
    patternRow({ id: "wp-1" }),
    patternRow({ id: "wp-2", title: "Cold open" }),
    patternRow({ id: "wp-3", title: "B-roll rule" }),
  ];
  const result = await importCorpus(
    db,
    ai,
    vec,
    ndjson("writing_patterns", rows),
    { tables: ["writing_patterns"] },
  );

  expect(result.counts).toEqual({ writing_patterns: 3 });
  expect(result.embedded).toEqual({ writing_patterns: 3 });

  // The D1 rows carry the derived sha and no embedded_at yet; the
  // upsert keeps rows the payload omits.
  const stored = db.rows("corpus_writing_patterns");
  expect(stored).toHaveLength(3);
  for (const row of stored) {
    expect(row.content_sha).toBe(
      await sha256Hex(embeddingText("writing_patterns", row)),
    );
    expect(row.embedded_at).toBe(result.importedAt);
  }

  // Vectors: prefixed ids, metadata that names the row, one per row.
  expect(vec.upserts).toHaveLength(3);
  expect(vec.upserts.map((v) => v.id)).toEqual(
    await Promise.all(
      rows.map(async (row) => `wp:${(await sha256Hex(row.id)).slice(0, 24)}`),
    ),
  );
  expect(vec.upserts[0].metadata).toEqual({
    table: "writing_patterns",
    id: "wp-1",
    title: "Hook first",
  });

  // Embedding calls: every text, in batches the model can carry.
  expect(ai.texts()).toEqual(
    rows.map((row) => embeddingText("writing_patterns", row)),
  );

  // The import is recorded.
  expect(db.mirror).toHaveLength(1);
  expect(JSON.parse(db.mirror[0][2])).toEqual(result.counts);
  expect(JSON.parse(db.mirror[0][3])).toEqual(result.embedded);
});

test("embedding calls never carry more than 8 texts", async () => {
  const db = fakeDb();
  const ai = fakeAi();
  const vec = fakeVec();
  const rows = Array.from({ length: 10 }, (_, i) =>
    patternRow({ id: `wp-${i + 1}` }),
  );
  await importCorpus(db, ai, vec, ndjson("writing_patterns", rows), {
    tables: ["writing_patterns"],
  });
  expect(ai.calls.map((call) => call.text.length)).toEqual([8, 2]);
  expect(vec.upserts).toHaveLength(10);
});

test("embedAll re-embeds even when no row changed", async () => {
  const db = fakeDb();
  const body = ndjson("writing_patterns", [patternRow()]);
  await importCorpus(db, fakeAi(), fakeVec(), body, {
    tables: ["writing_patterns"],
  });

  const ai = fakeAi();
  const vec = fakeVec();
  const result = await importCorpus(db, ai, vec, body, {
    tables: ["writing_patterns"],
    embedAll: true,
  });
  expect(result.embedded).toEqual({ writing_patterns: 1 });
  expect(ai.calls).toHaveLength(1);
  expect(vec.upserts).toHaveLength(1);
});

test("a second import of the same content embeds nothing", async () => {
  const db = fakeDb();
  const body = ndjson("writing_patterns", [patternRow()]);
  await importCorpus(db, fakeAi(), fakeVec(), body, {
    tables: ["writing_patterns"],
  });

  const ai = fakeAi();
  const vec = fakeVec();
  const result = await importCorpus(db, ai, vec, body, {
    tables: ["writing_patterns"],
  });
  expect(result.embedded).toEqual({ writing_patterns: 0 });
  expect(ai.calls).toHaveLength(0);
  expect(vec.upserts).toHaveLength(0);
  // embedded_at survives untouched.
  expect(db.rows("corpus_writing_patterns")[0].embedded_at).toBeTruthy();
});

test("a changed row re-embeds exactly once, under the same vector id", async () => {
  const db = fakeDb();
  await importCorpus(
    db,
    fakeAi(),
    fakeVec(),
    ndjson("writing_patterns", [
      patternRow({ id: "wp-1" }),
      patternRow({ id: "wp-2", title: "Cold open" }),
    ]),
    { tables: ["writing_patterns"] },
  );

  const ai = fakeAi();
  const vec = fakeVec();
  const result = await importCorpus(
    db,
    ai,
    vec,
    ndjson("writing_patterns", [
      patternRow({ id: "wp-1" }),
      patternRow({ id: "wp-2", title: "Cold open, colder" }),
    ]),
    { tables: ["writing_patterns"] },
  );
  expect(result.embedded).toEqual({ writing_patterns: 1 });
  expect(ai.texts()).toEqual([
    embeddingText("writing_patterns", {
      title: "Cold open, colder",
      description: "Grab attention.",
      content: "Open on motion, never on talk.",
      usage_rules: "Use once per script.",
    }),
  ]);
  expect(vec.upserts).toHaveLength(1);
  expect(vec.upserts[0].id).toBe(
    `wp:${(await sha256Hex("wp-2")).slice(0, 24)}`,
  );
});

test("a row the payload omits keeps its vector; a new row gets one", async () => {
  const db = fakeDb();
  await importCorpus(
    db,
    fakeAi(),
    fakeVec(),
    ndjson("writing_patterns", [
      patternRow({ id: "wp-1" }),
      patternRow({ id: "wp-2" }),
    ]),
    { tables: ["writing_patterns"] },
  );

  const ai = fakeAi();
  const vec = fakeVec();
  const result = await importCorpus(
    db,
    ai,
    vec,
    ndjson("writing_patterns", [
      patternRow({ id: "wp-1" }),
      patternRow({ id: "wp-3", title: "Newcomer" }),
    ]),
    { tables: ["writing_patterns"] },
  );
  // wp-2 is absent from the payload but must not suppress wp-3's embed;
  // wp-1 is unchanged and costs nothing.
  expect(result.embedded).toEqual({ writing_patterns: 1 });
  expect(vec.upserts.map((v) => v.id)).toEqual([
    `wp:${(await sha256Hex("wp-3")).slice(0, 24)}`,
  ]);
  // wp-2's row is still in D1 — a merge never deletes.
  expect(db.rows("corpus_writing_patterns").map((row) => row.id)).toContain(
    "wp-2",
  );
});

// ── searchCorpus ───────────────────────────────────────────────────────

test("search embeds the query and renders snippets from stored rows", async () => {
  const db = fakeDb();
  const ai = fakeAi();
  const vec = fakeVec();
  await importCorpus(db, ai, vec, ndjson("writing_patterns", [patternRow()]), {
    tables: ["writing_patterns"],
  });

  const queryVec = fakeVec();
  queryVec.canned = [
    {
      id: `wp:${(await sha256Hex("wp-1")).slice(0, 24)}`,
      score: 0.91,
      metadata: {
        table: "writing_patterns",
        id: "wp-1",
        title: "Hook first",
      },
    },
    {
      id: "wp:other",
      score: 0.42,
      metadata: { table: "writing_patterns", id: "wp-missing", title: "" },
    },
  ];
  const result = await searchCorpus(db, fakeAi(), queryVec, {
    query: "how to open a video",
  });
  expect(queryVec.queries[0].topK).toBe(8);
  expect(queryVec.queries[0].filter).toBeUndefined();
  // Vectorize's order is kept, best score first; the missing row gets
  // an empty snippet rather than disappearing.
  expect(result.matches.map((match) => match.score)).toEqual([0.91, 0.42]);
  expect(result.matches[0].snippet).toBe(
    embeddingText("writing_patterns", patternRow()).slice(0, 200),
  );
  expect(result.matches[1].snippet).toBe("");
});

test("a long embedding text is snippet-truncated to 200 characters", async () => {
  const db = fakeDb();
  await importCorpus(
    db,
    fakeAi(),
    fakeVec(),
    ndjson("writing_patterns", [
      patternRow({ id: "wp-long", content: "y".repeat(400) }),
    ]),
    { tables: ["writing_patterns"] },
  );
  const vec = fakeVec();
  vec.canned = [
    {
      id: `wp:${(await sha256Hex("wp-long")).slice(0, 24)}`,
      score: 1,
      metadata: { table: "writing_patterns", id: "wp-long", title: "t" },
    },
  ];
  const { matches } = await searchCorpus(db, fakeAi(), vec, {
    query: "q",
  });
  expect(matches[0].snippet.length).toBe(200);
});

test("a table filter narrows the vector query to that table", async () => {
  const db = fakeDb();
  const vec = fakeVec();
  await searchCorpus(db, fakeAi(), vec, {
    query: "opening hooks",
    k: 3,
    table: "prompts",
  });
  expect(vec.queries[0].topK).toBe(3);
  expect(vec.queries[0].filter).toEqual({ table: { $eq: "prompts" } });
});

test("search validates its parameters", async () => {
  const db = fakeDb();
  const ai = fakeAi();
  const vec = fakeVec();
  await expect(searchCorpus(db, ai, vec, { query: "  " })).rejects.toThrow(
    "invalid_query",
  );
  await expect(searchCorpus(db, ai, vec, { query: "q", k: 0 })).rejects.toThrow(
    "invalid_k",
  );
  await expect(
    searchCorpus(db, ai, vec, { query: "q", k: 26 }),
  ).rejects.toThrow("invalid_k");
  await expect(
    searchCorpus(db, ai, vec, { query: "q", k: 1.5 }),
  ).rejects.toThrow("invalid_k");
  await expect(
    searchCorpus(db, ai, vec, { query: "q", table: "ideas" }),
  ).rejects.toThrow("unknown_table");
});
