import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "@/lib/apiRoute";
import { dataApiFetch } from "@/lib/dataApiClient";
import { dataApiRoute, listParams, validSegment } from "@/lib/dataApiRoutes";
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
  expect(r.body).toEqual({ error: "Method Not Allowed", details: null });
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

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
