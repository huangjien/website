import { afterEach, beforeEach, expect, test, vi } from "vitest";
import fc from "fast-check";
import { ApiError } from "@/lib/apiClient";
import { dataApiFetch } from "@/lib/dataApiClient";
import { dataApiRoute, listParams, validSegment } from "@/lib/dataApiRoutes";
import { parseBacklog, parseBacklogSafe } from "@/lib/backlogParser";
import {
  isMediaSidecar,
  projectMediaType,
  sha256,
  validSegment as workerValidSegment,
} from "../../services/data-api/policy.mjs";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { getServerSession } from "next-auth/next";

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/fetchWithTimeout", () => ({ fetchWithTimeout: vi.fn() }));

beforeEach(() => {
  vi.stubEnv("DATA_API_TOKEN", "tok");
  vi.stubEnv("DATA_API_ADMIN_KEY", "admin-tok");
  vi.stubEnv("DATA_API_BASE_URL", "https://data.example.test/api/v1/");
  fetchWithTimeout.mockReset();
  getServerSession.mockReset();
  for (const level of ["info", "warn", "error"])
    vi.spyOn(console, level).mockImplementation(() => {});
});

function okResponse(payload, status = 200) {
  return {
    ok: true,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  };
}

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
    send(value) {
      this.body = value;
    },
    end() {},
  };
}

// ── backlogParser: error and ladder paths ──────────────────────────────

test("8f1c2aa parseBacklogSafe returns line-numbered error for stray line", () => {
  const { ideas, schema, error } = parseBacklogSafe(
    "schema: backlog/1\nideas:\n  - id: a\n    title: t\n  garbage line here\n",
  );
  expect(ideas).toEqual([]);
  expect(schema).toBe("");
  expect(error).toBe("unexpected line 5:   garbage line here");
});

test("3b90e71 parseBacklogSafe reports no ideas list", () => {
  expect(parseBacklogSafe("schema: backlog/1\n").error).toBe("no ideas list");
});

test("c47d902 unterminated quoted value is surfaced by parseBacklogSafe", () => {
  const { error } = parseBacklogSafe(
    'ideas:\n  - id: a\n    title: "starts\n    more: x\n',
  );
  expect(error).toBe("unterminated quoted value at line 3");
});

test("9d2e4b8 over-indented line inside a dash list fails", () => {
  const { error } = parseBacklogSafe(
    "ideas:\n  - id: a\n    topics:\n      - x\n        - y\n",
  );
  expect(error).toContain("unexpected line");
});

test("5a7f331 invalid idea id (empty and unbalanced quote) fails parsing", () => {
  expect(parseBacklogSafe("ideas:\n  - id:\n").error).toContain(
    "unexpected line 2",
  );
  expect(
    parseBacklogSafe('ideas:\n  - id: "open\n    title: t\n').error,
  ).toContain("unexpected line 2");
});

test("e10b644 non-id first line at item indent fails; top-level key ends list", () => {
  expect(parseBacklogSafe("ideas:\n  - name: x\n").error).toContain(
    "unexpected line 2",
  );

  const doc = "ideas:\n  - id: a\n    title: t\nother: value\n";
  const { ideas, schema } = parseBacklogSafe(doc);
  expect(ideas).toHaveLength(1);
  expect(schema).toBe("");
});

test("7c3d915 block scalars literal and folded plus blank-line handling", () => {
  const doc = [
    "schema: backlog/1",
    "ideas:",
    "  - id: a",
    "    body: |",
    "      line1",
    "",
    "      line2",
    "    summary: >",
    "      folded one",
    "      folded two",
    "    empty: |",
    "    title: t",
  ].join("\n");
  const [item] = parseBacklog(doc).ideas;
  expect(item.body).toBe("line1\n\nline2");
  expect(item.summary).toBe("folded one folded two");
  expect(item.empty).toBe("");
  expect(item.title).toBe("t");
});

test("2f6a80c block scalar whose body never appears yields empty value", () => {
  const [item] = parseBacklog("ideas:\n  - id: a\n    body: |\n").ideas;
  expect(item.body).toBe("");
});

test("b441e27 nested key with no children becomes empty object", () => {
  const [item] = parseBacklog("ideas:\n  - id: a\n    publish:\n").ideas;
  expect(item.publish).toEqual({});
});

test("6d8c4a3 links normalization covers list of strings and mapping", () => {
  const listForm = parseBacklog(
    "ideas:\n  - id: a\n    links:\n      - https://x\n",
  ).ideas;
  expect(listForm[0].links).toEqual([{ label: "", url: "https://x" }]);

  const mapForm = parseBacklog(
    "ideas:\n  - id: a\n    links:\n      docs: https://d\n",
  ).ideas;
  expect(mapForm[0].links).toEqual([{ label: "docs", url: "https://d" }]);
});

test("a9e5518 multi-line quoted scalar joins until closing quote", () => {
  const [item] = parseBacklog(
    'ideas:\n  - id: a\n    title: "first\n      second"\n',
  ).ideas;
  expect(item.title).toBe("first second");
});

test("1f2c3d4 comments and blank lines are skipped inside the ideas list", () => {
  const { ideas } = parseBacklog(
    "ideas:\n\n  # a note\n  - id: a\n    title: t\n\n",
  );
  expect(ideas).toHaveLength(1);
  expect(ideas[0].id).toBe("a");
});

test("0b7d9e2 quoted ids are unwrapped", () => {
  const [item] = parseBacklog('ideas:\n  - id: "quoted"\n').ideas;
  expect(item.id).toBe("quoted");
});

// ── dataApiClient ──────────────────────────────────────────────────────

test("f3a1c5b missing token throws ApiError 500", async () => {
  vi.stubEnv("DATA_API_TOKEN", "");
  await expect(dataApiFetch("ideas")).rejects.toMatchObject({
    status: 500,
    message: "Data API is not configured",
  });
});

test("d5e7f91 request URL, params and auth header are built correctly", async () => {
  fetchWithTimeout.mockResolvedValue(okResponse({ ok: true }));
  await dataApiFetch("/ideas", {
    params: { limit: 25, after: "cursor-1" },
  });
  const [url, options] = fetchWithTimeout.mock.calls[0];
  expect(url).toBe(
    "https://data.example.test/api/v1/ideas?limit=25&after=cursor-1",
  );
  expect(options.method).toBe("GET");
  expect(options.headers.Authorization).toBe("Bearer tok");
});

test("97c1d0e admin requests hit the worker origin root with admin key", async () => {
  vi.stubEnv("DATA_API_BASE_URL", "https://data.example.test/api/v1");
  fetchWithTimeout.mockResolvedValue(okResponse({ ok: true }));
  await dataApiFetch("/admin/tokens/api", { admin: true });
  const [url, options] = fetchWithTimeout.mock.calls[0];
  expect(url.startsWith("https://data.example.test/admin/tokens/api?")).toBe(
    true,
  );
  expect(options.headers.Authorization).toBe("Bearer admin-tok");
});

test("4a8b2d6 invalid limit and overlong cursor throw ApiError 400", async () => {
  await expect(
    dataApiFetch("/ideas", { params: { limit: NaN } }),
  ).rejects.toMatchObject({ status: 400, message: "Invalid limit" });
  await expect(
    dataApiFetch("/ideas", { params: { after: "x".repeat(2049) } }),
  ).rejects.toMatchObject({ status: 400, message: "Invalid after cursor" });
  expect(fetchWithTimeout).not.toHaveBeenCalled();
});

test("c8d0f12 limit is clamped and rounded; missing params default to 100", async () => {
  fetchWithTimeout.mockResolvedValue(okResponse([]));
  await dataApiFetch("/ideas", { params: { limit: 9999.7 } });
  expect(fetchWithTimeout.mock.calls[0][0]).toContain("limit=500");

  await dataApiFetch("/ideas");
  expect(fetchWithTimeout.mock.calls[1][0]).toContain("limit=100");
});

test("e2b94a0 body is JSON-encoded with content-type", async () => {
  fetchWithTimeout.mockResolvedValue(okResponse({ id: 1 }));
  await dataApiFetch("/ideas", { method: "POST", body: { title: "t" } });
  const [, options] = fetchWithTimeout.mock.calls[0];
  expect(options.body).toBe(JSON.stringify({ title: "t" }));
  expect(options.headers["Content-Type"]).toBe("application/json");
});

test("6f9d1c3 non-ok responses map to ApiError with worker error code", async () => {
  fetchWithTimeout.mockResolvedValue({
    ok: false,
    status: 418,
    json: async () => ({ error: "teapot" }),
  });
  await expect(dataApiFetch("/ideas")).rejects.toMatchObject({
    status: 418,
    message: "Data API error: teapot",
  });

  fetchWithTimeout.mockResolvedValue({
    ok: false,
    status: 503,
    json: async () => {
      throw new Error("no body");
    },
  });
  await expect(dataApiFetch("/ideas")).rejects.toMatchObject({
    status: 503,
    message: "Data API error: HTTP 503",
  });
});

test("8a3c7d5 network failure without binding yields 502", async () => {
  fetchWithTimeout.mockRejectedValue(new Error("boom"));
  await expect(dataApiFetch("/ideas")).rejects.toMatchObject({
    status: 502,
    message: "Data API unreachable",
  });
});

test("b1e4a77 binding fetch is preferred and retried over public endpoint on failure for GET", async () => {
  const bindingFetch = vi
    .fn()
    .mockRejectedValueOnce(new Error("binding down"))
    .mockResolvedValueOnce(okResponse({ via: "public" }));
  globalThis[Symbol.for("__cloudflare-context__")] = {
    env: { DATA_API: { fetch: bindingFetch } },
  };
  try {
    fetchWithTimeout.mockResolvedValue(okResponse({ via: "public" }));
    const result = await dataApiFetch("/ideas");
    expect(result).toEqual({ via: "public" });
    expect(bindingFetch).toHaveBeenCalledTimes(1);
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
  } finally {
    delete globalThis[Symbol.for("__cloudflare-context__")];
  }
});

test("c5d8e21 binding failure for POST does not retry and yields 502", async () => {
  globalThis[Symbol.for("__cloudflare-context__")] = {
    env: { DATA_API: { fetch: vi.fn().mockRejectedValue(new Error("down")) } },
  };
  try {
    await expect(
      dataApiFetch("/ideas", { method: "POST", body: {} }),
    ).rejects.toMatchObject({ status: 502 });
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  } finally {
    delete globalThis[Symbol.for("__cloudflare-context__")];
  }
});

test("d7a9f04 binding success is used directly", async () => {
  const binding = {
    fetch: vi.fn().mockResolvedValue(okResponse({ via: "binding" })),
  };
  globalThis[Symbol.for("__cloudflare-context__")] = {
    env: { DATA_API: binding },
  };
  try {
    const result = await dataApiFetch("/ideas");
    expect(result).toEqual({ via: "binding" });
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  } finally {
    delete globalThis[Symbol.for("__cloudflare-context__")];
  }
});

test("9f0c3a8 parse modes raw, text, 204-null and default json", async () => {
  const rawResponse = { ok: true, status: 200 };
  fetchWithTimeout.mockResolvedValue(rawResponse);
  expect(await dataApiFetch("/f", { parse: "raw" })).toBe(rawResponse);

  fetchWithTimeout.mockResolvedValue(okResponse("hello"));
  expect(await dataApiFetch("/f", { parse: "text" })).toBe(
    JSON.stringify("hello"),
  );

  fetchWithTimeout.mockResolvedValue(okResponse(undefined, 204));
  expect(await dataApiFetch("/f")).toBeNull();

  fetchWithTimeout.mockResolvedValue(okResponse({ data: 1 }));
  expect(await dataApiFetch("/f")).toEqual({ data: 1 });
});

// ── dataApiRoutes ──────────────────────────────────────────────────────

test("2c6e8b9 validSegment mirrors worker semantics across adversarial strings", () => {
  for (const s of [
    "",
    ".",
    "..",
    ".hidden",
    "a/b",
    "a\\b",
    "a\u0000b",
    "a\nb",
    null,
    42,
  ]) {
    expect(validSegment(s)).toBe(false);
  }
  expect(validSegment("ideas")).toBe(true);
  expect(validSegment("a.b")).toBe(true);
});

test("e4a1f37 listParams keeps finite non-empty limits and cursors only", () => {
  expect(listParams({ limit: "20", after: "c" })).toEqual({
    limit: 20,
    after: "c",
  });
  expect(listParams({ limit: "", after: "" })).toEqual({});
  expect(listParams({ limit: "abc" })).toEqual({});
  expect(listParams({ limit: 7 })).toEqual({ limit: 7 });
  expect(listParams({})).toEqual({});
});

test("a1d4c08 dataApiRoute rejects disallowed methods with 405 before auth", async () => {
  const handler = dataApiRoute(["GET"], async () => {});
  const r = res();
  await handler({ method: "POST", headers: {} }, r);
  expect(r.statusCode).toBe(405);
  expect(r.headers.Allow).toBe("GET");
  expect(r.body).toEqual({ error: "Method Not Allowed" });
  expect(getServerSession).not.toHaveBeenCalled();
});

test("f6b2d94 dataApiRoute returns 401 without a session", async () => {
  getServerSession.mockResolvedValue(null);
  const handler = dataApiRoute(["GET"], async () => {});
  const r = res();
  await handler({ method: "GET", headers: {} }, r);
  expect(r.statusCode).toBe(401);
  expect(r.body).toEqual({ error: "Unauthorized", details: null });
});

test("d9e0a45 dataApiRoute sets no-store and runs the handler with a session", async () => {
  getServerSession.mockResolvedValue({ user: { name: "e" } });
  const inner = vi.fn(async () => {});
  const handler = dataApiRoute(["GET", "POST"], inner);
  const r = res();
  await handler({ method: "GET", headers: {} }, r);
  expect(inner).toHaveBeenCalledTimes(1);
  expect(r.headers["Cache-Control"]).toBe("no-store");
  expect(r.statusCode).toBe(200);
});

test("3e7c1f6 handler errors are surfaced as status + error body", async () => {
  getServerSession.mockResolvedValue({ user: { name: "e" } });
  const handler = dataApiRoute(["GET"], async () => {
    throw new ApiError("nope", 404);
  });
  const r = res();
  await handler({ method: "GET", headers: {} }, r);
  expect(r.statusCode).toBe(404);
  expect(r.body).toEqual({ error: "nope", details: null });
});

// ── services/data-api/policy.mjs ───────────────────────────────────────

test("7b2d5c9 worker validSegment rejects empty, dotted, and path-ish segments", () => {
  expect(workerValidSegment("ok")).toBe(true);
  expect(workerValidSegment("")).toBe(false);
  expect(workerValidSegment(".x")).toBe(false);
  expect(workerValidSegment("a/b")).toBe(false);
  expect(workerValidSegment("a\\b")).toBe(false);
  expect(workerValidSegment("a\u007f")).toBe(false);
});

test("c0f9e13 projectMediaType maps known extensions case-insensitively", () => {
  expect(projectMediaType("a/b/c.md")).toBe("text/markdown");
  expect(projectMediaType("X.YAML")).toBe("application/yaml");
  expect(projectMediaType("clip.MP4.json")).toBe("application/json");
  expect(projectMediaType("noext")).toBe("application/octet-stream");
  expect(projectMediaType("unknown.qqq")).toBeUndefined();
  expect(projectMediaType("nested/dir/file.sh")).toBe("text/plain");
});

test("aa17b3e isMediaSidecar detects audio/video/image sidecars and cache files", () => {
  expect(isMediaSidecar("scene_1.wav.json")).toBe(true);
  expect(isMediaSidecar("scene_10.cache.json")).toBe(true);
  expect(isMediaSidecar("img.PNG.json")).toBe(true);
  expect(isMediaSidecar("notes.txt.json")).toBe(false);
  expect(isMediaSidecar("song.mp3")).toBe(false);
});

test("bd31e77 sha256 hex-encodes the digest of its input", async () => {
  const hex = await sha256(new TextEncoder().encode("abc"));
  expect(hex).toBe(
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("ee5f9a1 parseBacklog is a pure function of its text", async () => {
  await fc.assert(
    fc.property(
      fc.string().filter((s) => !/^ {2}- id:/m.test(s) && !/ideas:/m.test(s)),
      (junk) => {
        const result = parseBacklogSafe(junk);
        expect(result.error).not.toBeNull();
        expect(result.ideas).toEqual([]);
      },
    ),
    { numRuns: 200 },
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
