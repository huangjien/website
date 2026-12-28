import { beforeEach, expect, test, vi } from "vitest";
import schemaRoute from "@/pages/api/data-api/corpus/schema";
import rowRoute from "@/pages/api/data-api/corpus/row";
import searchRoute from "@/pages/api/data-api/corpus/search";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { getServerSession } from "next-auth/next";

vi.mock("next-auth/next", () => ({
  getServerSession: vi.fn(async () => ({ user: { name: "fixture" } })),
}));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/fetchWithTimeout", () => ({
  fetchWithTimeout: vi.fn(),
  parseErrorResponse: vi.fn(async (response) => {
    try {
      const data = await response.json();
      return data?.message || data?.error || "";
    } catch {
      return "";
    }
  }),
}));

beforeEach(() => {
  vi.stubEnv("DATA_API_TOKEN", "tok");
  vi.stubEnv("DATA_API_BASE_URL", "https://data.example.test/api/v1/");
  for (const level of ["info", "warn", "error"])
    vi.spyOn(console, level).mockImplementation(() => {});
});

const okResponse = (payload) => ({
  ok: true,
  status: 200,
  json: async () => payload,
});

function makeRes() {
  const res = { headers: {}, statusCode: 200, body: null };
  res.setHeader = (key, value) => {
    res.headers[key] = value;
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    res.body = data;
    return res;
  };
  return res;
}

async function request(handler, { method = "GET", query = {}, body } = {}) {
  const res = makeRes();
  await handler({ method, query, body, headers: {} }, res);
  return res;
}

test("45fa201 schema route passes the manifest through on a session-guarded GET", async () => {
  const manifest = { schema: "corpus/1", tables: { story_lines: {} } };
  fetchWithTimeout.mockResolvedValue(okResponse(manifest));
  const res = await request(schemaRoute);
  expect(fetchWithTimeout.mock.calls[0][0]).toBe(
    "https://data.example.test/api/v1/corpus/schema?limit=100",
  );
  expect(res.statusCode).toBe(200);
  expect(res.body).toBe(manifest);
  expect(res.headers["Cache-Control"]).toBe("no-store");
});

test("b82c6e0 row route forwards table and id as worker query params", async () => {
  fetchWithTimeout.mockResolvedValue(okResponse({ rows: [{ id: "sl-1" }] }));
  const res = await request(rowRoute, {
    query: { table: "story_lines", id: "sl-1" },
  });
  const url = new URL(fetchWithTimeout.mock.calls[0][0]);
  expect(url.pathname).toBe("/api/v1/corpus/row");
  expect(url.searchParams.get("table")).toBe("story_lines");
  expect(url.searchParams.get("id")).toBe("sl-1");
  expect(res.body.rows).toEqual([{ id: "sl-1" }]);

  fetchWithTimeout.mockClear();
  await request(rowRoute, { query: { table: "writing_patterns" } });
  const listUrl = new URL(fetchWithTimeout.mock.calls[0][0]);
  expect(listUrl.searchParams.get("table")).toBe("writing_patterns");
  expect(listUrl.searchParams.get("id")).toBeNull();
});

test("73c1f55 row route rejects a missing table without calling the worker", async () => {
  const res = await request(rowRoute, { query: {} });
  expect(res.statusCode).toBe(400);
  expect(res.body.error).toBe("table is required");
  expect(fetchWithTimeout).not.toHaveBeenCalled();
});

test("e7f3a21 row route PUT accepts the table from the JSON body", async () => {
  fetchWithTimeout.mockResolvedValue(okResponse({ ok: true }));
  const res = await request(rowRoute, {
    method: "PUT",
    body: { table: "story_lines", row: { id: "sl-1", title: "x" } },
  });
  expect(res.statusCode).toBe(200);
  const [url, options] = fetchWithTimeout.mock.calls[0];
  expect(url).toBe("https://data.example.test/api/v1/corpus/row?limit=100");
  expect(options.method).toBe("PUT");
  expect(JSON.parse(options.body)).toEqual({
    table: "story_lines",
    row: { id: "sl-1", title: "x" },
  });
  expect(res.body).toEqual({ ok: true });
});

test("c98ab12 search route posts the query, table and k to the worker", async () => {
  fetchWithTimeout.mockResolvedValue(
    okResponse({ matches: [{ table: "story_lines", id: "sl-1", score: 0.9 }] }),
  );
  const res = await request(searchRoute, {
    method: "POST",
    body: { query: "  英雄的宿命  ", table: "story_lines", k: 5 },
  });
  const [url, options] = fetchWithTimeout.mock.calls[0];
  expect(url).toBe("https://data.example.test/api/v1/corpus/search?limit=100");
  expect(options.method).toBe("POST");
  const payload = JSON.parse(options.body);
  expect(payload.query).toBe("英雄的宿命");
  expect(payload.table).toBe("story_lines");
  expect(payload.k).toBe(5);
  expect(res.body.matches).toHaveLength(1);
});

test("e4b7d09 search route trims invalid k and rejects an empty query", async () => {
  fetchWithTimeout.mockResolvedValue(okResponse({ matches: [] }));
  await request(searchRoute, {
    method: "POST",
    body: { query: "x", k: "9" },
  });
  const payload = JSON.parse(fetchWithTimeout.mock.calls[0][1].body);
  expect(payload).toEqual({ query: "x" });

  const res = await request(searchRoute, {
    method: "POST",
    body: { query: "   " },
  });
  expect(res.statusCode).toBe(400);
  expect(res.body.error).toBe("query is required");
});

test("a1d94b3 corpus routes require a session", async () => {
  getServerSession.mockResolvedValueOnce(null);
  const res = await request(rowRoute, { query: { table: "story_lines" } });
  expect(res.statusCode).toBe(401);
  expect(fetchWithTimeout).not.toHaveBeenCalled();
});
