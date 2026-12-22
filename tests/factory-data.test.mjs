import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getServerSession } from "next-auth/next";
import {
  buildMergeStatements,
  buildTableStatements,
  factoryManifest,
  importFactory,
  parseImportBody,
  parseModeHeader,
  parseTablesHeader,
  parseVersionHeader,
  readFactoryIdeas,
  SUPPORTED_SOURCE_SCHEMA_VERSION,
} from "../../services/data-api/factory.mjs";
import { toIdeaCards } from "@/lib/factoryIdeas";
import { assertSupportedSchemaVersion } from "@/lib/factorySchema";
import { dataApiFetch } from "@/lib/dataApiClient";
import ideasRoute from "@/pages/api/data-api/factory/ideas";

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/dataApiClient", () => ({ dataApiFetch: vi.fn() }));

beforeEach(() => {
  getServerSession.mockReset();
  dataApiFetch.mockReset();
  for (const level of ["info", "warn", "error"])
    vi.spyOn(console, level).mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function res() {
  return {
    headers: {},
    statusCode: 200,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
    },
    end() {},
  };
}

// ── services/data-api/factory.mjs ──────────────────────────────────────

test("factory manifest lists the mirrored tables with their columns", () => {
  const manifest = factoryManifest();
  expect(manifest.schema).toBe("factory/1");
  expect(manifest.schemaVersion).toBe(SUPPORTED_SOURCE_SCHEMA_VERSION);
  expect(manifest.tables.ideas.source).toBe("ideas");
  expect(manifest.tables.ideas.columns).toContain("payload");
  expect(manifest.tables.ideas.key).toEqual(["id"]);
  expect(manifest.tables.links.source).toBe("links");
  expect(manifest.tables.links.key).toEqual(["idea_id", "lane"]);
});

test("version header: readable versions pass, newer ones are refused", () => {
  expect(parseVersionHeader("3")).toBe(3);
  expect(() => parseVersionHeader(null)).toThrow("invalid_schema_version");
  expect(() => parseVersionHeader("latest")).toThrow("invalid_schema_version");
  try {
    parseVersionHeader("4");
    expect.unreachable("newer version must be refused");
  } catch (cause) {
    expect(cause.code).toBe("unsupported_schema_version");
    expect(cause.status).toBe(409);
  }
});

test("tables header: declared tables are checked against the registry", () => {
  expect(parseTablesHeader("ideas,links")).toEqual(["ideas", "links"]);
  expect(parseTablesHeader(" ideas ")).toEqual(["ideas"]);
  expect(() => parseTablesHeader(null)).toThrow("missing_tables");
  expect(() => parseTablesHeader(",")).toThrow("missing_tables");
  expect(() => parseTablesHeader("videos")).toThrow("unknown_table");
});

test("import body: rows are grouped and validated against the registry", () => {
  const body = [
    JSON.stringify({ table: "ideas", row: ideaRow() }),
    JSON.stringify({ table: "links", row: linkRow() }),
    "",
  ].join("\n");
  const rows = parseImportBody(body, ["ideas", "links"]);
  expect(rows.ideas).toHaveLength(1);
  expect(rows.links).toHaveLength(1);

  const reject = (line, tables = ["ideas", "links"], code) => {
    try {
      parseImportBody(line, tables);
      expect.unreachable(`${code} must be rejected`);
    } catch (cause) {
      expect(cause.code).toBe(code);
    }
  };
  reject("not json", ["ideas"], "invalid_json");
  reject(
    JSON.stringify({ table: "videos", row: {} }),
    ["ideas"],
    "unknown_table",
  );
  reject(
    JSON.stringify({ table: "links", row: linkRow() }),
    ["ideas"],
    "table_not_declared",
  );
  reject(JSON.stringify({ table: "ideas", row: [] }), ["ideas"], "invalid_row");
  reject(
    JSON.stringify({ table: "ideas", row: { id: "a" } }),
    ["ideas"],
    "missing_column",
  );
  reject(
    JSON.stringify({
      table: "ideas",
      row: { ...ideaRow(), progress: { made: 1 } },
    }),
    ["ideas"],
    "unknown_column",
  );
  reject(
    JSON.stringify({ table: "ideas", row: { ...ideaRow(), id: ["a"] } }),
    ["ideas"],
    "invalid_value",
  );
});

function ideaRow(overrides = {}) {
  return {
    id: "2026-12-01-idea",
    ordinal: 0,
    topic: "an idea",
    status: "drafted",
    project: "proj-1",
    source: "note",
    created: "2026-12-01",
    judge_score: 86,
    judge_rank: 7,
    judge_eligible: 1,
    judged_at: "2026-12-11 07:34:30",
    payload: JSON.stringify({ note: "n", anchors: ["a"] }),
    ...overrides,
  };
}

function linkRow(overrides = {}) {
  return {
    idea_id: "2026-12-01-idea",
    lane: "yt-zh",
    url: "https://youtu.be/abc",
    platform: "youtube",
    video_id: "abc",
    ...overrides,
  };
}

/** A D1 stub: captures batches, answers reads from canned tables. */
function fakeDb({ mirror = [], ideas = [], links = [] } = {}) {
  const batches = [];
  // The stub answers in the order the real query's ORDER BY would.
  ideas = [...ideas].sort(
    (a, b) =>
      (a.ordinal ?? 0) - (b.ordinal ?? 0) ||
      String(a.id).localeCompare(String(b.id)),
  );
  const db = {
    prepare(sql) {
      const statement = {
        sql,
        params: [],
        bind(...params) {
          this.params = params;
          return this;
        },
        async all() {
          if (sql.includes("FROM factory_mirror")) return { results: mirror };
          if (sql.includes("FROM factory_ideas")) return { results: ideas };
          if (sql.includes("FROM factory_links")) return { results: links };
          return { results: [] };
        },
      };
      return statement;
    },
    async batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ success: true }));
    },
  };
  return { db, batches };
}

test("table statements: a delete, then inserts chunked under D1's limits", () => {
  const { db } = fakeDb();
  const spec = factoryManifest().tables.ideas;
  const rows = Array.from({ length: 19 }, (_, i) => ideaRow({ id: `id-${i}` }));
  const statements = buildTableStatements(db, spec, rows);
  expect(statements[0].sql).toBe("DELETE FROM factory_ideas");
  const inserts = statements.slice(1);
  expect(inserts).toHaveLength(3); // 8 rows per statement at 12 columns
  expect(inserts[0].params).toHaveLength(8 * 12);
  expect(inserts[1].params).toHaveLength(8 * 12);
  expect(inserts[2].params).toHaveLength(3 * 12);
  expect(inserts[0].sql).toContain(
    "INSERT INTO factory_ideas (id,ordinal,topic,status,project,source,created,judge_score,judge_rank,judge_eligible,judged_at,payload)",
  );
  // A row whose payload alone exceeds the byte cap gets its own statement.
  const big = ideaRow({
    id: "big",
    payload: "x".repeat(70 * 1024),
  });
  const oneBig = buildTableStatements(db, spec, [rows[0], big, rows[1]]);
  expect(oneBig).toHaveLength(4);
  expect(oneBig[2].params).toHaveLength(12);
  expect(oneBig[2].params[11]).toBe(big.payload);
});

test("mode header: absent or empty is a full import, junk is refused", () => {
  expect(parseModeHeader(null)).toBe("full");
  expect(parseModeHeader("")).toBe("full");
  expect(parseModeHeader(" merge ")).toBe("merge");
  expect(parseModeHeader("full")).toBe("full");
  try {
    parseModeHeader("banana");
    expect.unreachable("an unknown mode must be refused");
  } catch (cause) {
    expect(cause.code).toBe("invalid_mode");
  }
});

test("merge statements: upserts only, no delete, chunked under D1's limits", () => {
  const { db } = fakeDb();
  const spec = factoryManifest().tables.ideas;
  const rows = Array.from({ length: 19 }, (_, i) => ideaRow({ id: `id-${i}` }));
  const statements = buildMergeStatements(db, spec, rows);
  expect(statements).toHaveLength(3); // 8 rows per statement at 12 columns
  expect(statements[0].params).toHaveLength(8 * 12);
  expect(statements[2].params).toHaveLength(3 * 12);
  expect(statements[0].sql).toContain("INSERT INTO factory_ideas");
  expect(statements[0].sql).toContain("ON CONFLICT (id) DO UPDATE SET");
  expect(statements[0].sql).toContain("status = excluded.status");
  expect(statements[0].sql).not.toContain("DELETE");
  // The key column is the conflict target, never an update target.
  expect(statements[0].sql).not.toContain("id = excluded.id");

  // Composite key: links conflict on (idea_id, lane).
  const linkStatements = buildMergeStatements(
    db,
    factoryManifest().tables.links,
    [linkRow()],
  );
  expect(linkStatements[0].sql).toContain(
    "ON CONFLICT (idea_id, lane) DO UPDATE SET url = excluded.url",
  );
});

test("import in merge mode upserts the payload and leaves the rest alone", async () => {
  const { db, batches } = fakeDb();
  const body = [JSON.stringify({ table: "ideas", row: ideaRow() })].join("\n");
  const result = await importFactory(db, body, {
    schemaVersion: 3,
    tables: ["ideas"],
    mode: "merge",
  });
  expect(result.counts).toEqual({ ideas: 1 });
  // One batch for the table, one for the mirror state row.
  expect(batches).toHaveLength(2);
  expect(batches[0]).toHaveLength(1);
  expect(batches[0][0].sql).toContain("ON CONFLICT (id) DO UPDATE SET");
  expect(batches[0][0].sql).not.toContain("DELETE");
});

test("import in merge mode with no rows writes no table statements", async () => {
  const { db, batches } = fakeDb();
  const result = await importFactory(db, "", {
    schemaVersion: 3,
    tables: ["ideas"],
    mode: "merge",
  });
  expect(result.counts).toEqual({ ideas: 0 });
  // No table statements at all — merge never wipes, so the only batch
  // left is the factory_mirror state row.
  expect(batches).toHaveLength(1);
  expect(batches[0][0].sql).toContain("INSERT INTO factory_mirror");
});

test("import replaces each declared table and records the import", async () => {
  const { db, batches } = fakeDb();
  const body = [
    JSON.stringify({ table: "ideas", row: ideaRow() }),
    JSON.stringify({ table: "ideas", row: ideaRow({ id: "second" }) }),
    JSON.stringify({ table: "links", row: linkRow() }),
  ].join("\n");
  const result = await importFactory(db, body, {
    schemaVersion: 3,
    tables: ["ideas", "links"],
  });
  expect(result.schemaVersion).toBe(3);
  expect(result.counts).toEqual({ ideas: 2, links: 1 });
  expect(result.importedAt).toBeTruthy();
  // One batch per table: delete + inserts stay atomic per table.
  expect(batches).toHaveLength(3);
  expect(batches[0][0].sql).toBe("DELETE FROM factory_ideas");
  expect(batches[1][0].sql).toBe("DELETE FROM factory_links");
  // The mirror state row lands last, alone in its transaction.
  const state = batches[2];
  expect(state).toHaveLength(1);
  expect(state[0].sql).toContain("INSERT INTO factory_mirror");
  expect(state[0].params[0]).toBe(3);
  expect(state[0].params[2]).toBe(JSON.stringify({ ideas: 2, links: 1 }));
});

test("a table pushed with no rows is emptied, not left stale", async () => {
  const { db, batches } = fakeDb();
  const result = await importFactory(db, "", {
    schemaVersion: 3,
    tables: ["ideas"],
  });
  expect(result.counts).toEqual({ ideas: 0 });
  expect(batches[0]).toHaveLength(1); // just the delete
  expect(batches[0][0].sql).toBe("DELETE FROM factory_ideas");
});

test("the mirror read joins links and keeps ordinal order", async () => {
  const { db } = fakeDb({
    mirror: [{ schema_version: 3, imported_at: "2026-12-14T10:00:00Z" }],
    ideas: [
      ideaRow({ id: "second", ordinal: 1 }),
      ideaRow({ id: "first", ordinal: 0 }),
    ],
    links: [
      linkRow({ idea_id: "first" }),
      linkRow({ idea_id: "first", lane: "bili-zh", video_id: null }),
    ],
  });
  const state = await readFactoryIdeas(db);
  expect(state.schemaVersion).toBe(3);
  expect(state.importedAt).toBe("2026-12-14T10:00:00Z");
  expect(state.ideas.map((idea) => idea.id)).toEqual(["first", "second"]);
  expect(state.ideas[0].links).toEqual([
    {
      lane: "yt-zh",
      url: "https://youtu.be/abc",
      platform: "youtube",
      videoId: "abc",
    },
    {
      lane: "bili-zh",
      url: "https://youtu.be/abc",
      platform: "youtube",
      videoId: null,
    },
  ]);
  expect(state.ideas[1].links).toEqual([]);
});

test("an empty mirror reports no state and no ideas", async () => {
  const { db } = fakeDb();
  const state = await readFactoryIdeas(db);
  expect(state).toEqual({ schemaVersion: null, importedAt: null, ideas: [] });
});

// ── src/lib/factorySchema.js ───────────────────────────────────────────

test("the schema gate allows null and the supported version, refuses newer", () => {
  expect(() => assertSupportedSchemaVersion(null)).not.toThrow();
  expect(() => assertSupportedSchemaVersion(3)).not.toThrow();
  try {
    assertSupportedSchemaVersion(4);
    expect.unreachable("a newer mirror must be refused");
  } catch (cause) {
    expect(cause.status).toBe(409);
    expect(cause.message).toContain("newer than this site supports");
  }
  try {
    assertSupportedSchemaVersion("3");
    expect.unreachable("a non-number must be refused");
  } catch (cause) {
    expect(cause.status).toBe(500);
  }
});

// ── src/lib/factoryIdeas.js ────────────────────────────────────────────

test("cards come from the ideas columns, the payload and the links", () => {
  const [card] = toIdeaCards([
    {
      ...ideaRow(),
      judgeScore: 86,
      judgeRank: 7,
      judgeEligible: 1,
      judgedAt: "2026-12-11 07:34:30",
      payload: JSON.stringify({
        note: "watch this",
        anchors: ["hook"],
        content: "# brief",
        progress: { "make-zh": "2026-12-12 01:21:34" },
      }),
      links: [
        {
          lane: "yt-zh",
          url: "https://youtu.be/abc",
          platform: "youtube",
          videoId: "abc",
        },
      ],
    },
  ]);
  expect(card.id).toBe("2026-12-01-idea");
  expect(card.status).toBe("drafted");
  expect(card.judge).toEqual({
    score: 86,
    rank: 7,
    judged_at: "2026-12-11 07:34:30",
  });
  expect(card.note).toBe("watch this");
  expect(card.anchors).toEqual(["hook"]);
  expect(card.content).toBe("# brief");
  expect(card.progress).toEqual({ "make-zh": "2026-12-12 01:21:34" });
  expect(card.links).toEqual([
    {
      label: "yt-zh",
      url: "https://youtu.be/abc",
      platform: "youtube",
    },
  ]);
});

test("dotted receipts coexist with the completed lane after the mapping", () => {
  const [card] = toIdeaCards([
    {
      ...ideaRow(),
      payload: JSON.stringify({
        progress: {
          "make-zh": "2026-12-12 01:21:34",
          "make-zh.partial": '{"done":["tts"],"stopped":"preview"}',
        },
      }),
    },
  ]);
  expect(Object.keys(card.progress)).toEqual(["make-zh", "make-zh.partial"]);
});

test("a corrupt payload renders an empty card instead of throwing", () => {
  const [card] = toIdeaCards([{ ...ideaRow(), payload: "{broken" }]);
  expect(card.id).toBe("2026-12-01-idea");
  expect(card.note).toBeUndefined();
  expect(card.links).toEqual([]);
  expect(toIdeaCards(null)).toEqual([]);
});

// ── src/pages/api/data-api/factory/ideas.js ────────────────────────────

test("the route refuses disallowed methods before touching the API", async () => {
  const r = res();
  await ideasRoute({ method: "POST", headers: {} }, r);
  expect(r.statusCode).toBe(405);
  expect(dataApiFetch).not.toHaveBeenCalled();
});

test("the route returns 401 without a session", async () => {
  getServerSession.mockResolvedValue(null);
  const r = res();
  await ideasRoute({ method: "GET", headers: {} }, r);
  expect(r.statusCode).toBe(401);
  expect(dataApiFetch).not.toHaveBeenCalled();
});

test("the route proxies the mirror and maps its rows to cards", async () => {
  getServerSession.mockResolvedValue({ user: { name: "e" } });
  dataApiFetch.mockResolvedValue({
    schemaVersion: 3,
    importedAt: "2026-12-14T10:00:00Z",
    ideas: [ideaRow()],
  });
  const r = res();
  await ideasRoute({ method: "GET", headers: {} }, r);
  expect(dataApiFetch).toHaveBeenCalledWith("/factory/ideas");
  expect(r.headers["Cache-Control"]).toBe("no-store");
  expect(r.statusCode).toBe(200);
  expect(r.body.schemaVersion).toBe(3);
  expect(r.body.importedAt).toBe("2026-12-14T10:00:00Z");
  expect(r.body.ideas[0].id).toBe("2026-12-01-idea");
});

test("the route refuses a mirror written by a newer factory", async () => {
  getServerSession.mockResolvedValue({ user: { name: "e" } });
  dataApiFetch.mockResolvedValue({
    schemaVersion: 4,
    importedAt: "2026-12-14T10:00:00Z",
    ideas: [],
  });
  const r = res();
  await ideasRoute({ method: "GET", headers: {} }, r);
  expect(r.statusCode).toBe(409);
  expect(r.body.error).toContain("newer than this site supports");
});
