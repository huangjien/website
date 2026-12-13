import { describe, test, expect, vi } from "vitest";
import {
  parseMutationErrorPayload,
  getMutationErrorMessage,
} from "@/lib/mutationError";
import {
  recordRequest,
  recordError,
  getMetrics,
  resetMetrics,
  withMetrics,
} from "@/lib/metrics";

describe("parseMutationErrorPayload", () => {
  test("m1a2b3c returns parsed json body", async () => {
    const response = { json: async () => ({ error: "boom", retryAfter: 2 }) };
    await expect(parseMutationErrorPayload(response)).resolves.toEqual({
      error: "boom",
      retryAfter: 2,
    });
  });

  test("b4c5d6e returns empty object when json parsing fails", async () => {
    const response = { json: async () => Promise.reject(new Error("bad")) };
    await expect(parseMutationErrorPayload(response)).resolves.toEqual({});
  });
});

describe("getMutationErrorMessage", () => {
  const makeT = () => {
    const calls = [];
    const t = (key, opts) => {
      calls.push({ key, opts });
      return opts?.defaultValue ?? key;
    };
    t.calls = calls;
    return t;
  };
  const base = (overrides = {}) => ({
    t: makeT(),
    authKey: "auth",
    validationKey: "validation",
    rateLimitKey: "rateLimit",
    timeoutKey: "timeout",
    serverKey: "server",
    fallbackKey: "fallback",
    fallbackDefaultValue: "Something went wrong",
    ...overrides,
  });

  test("c5d6e7f uses auth message for 401 and 403", () => {
    for (const status of [401, 403]) {
      const ctx = base();
      const msg = getMutationErrorMessage({
        ...ctx,
        response: { status },
        payload: { error: "ignored" },
      });
      expect(msg).toBe("Your session expired. Please sign in and retry.");
      expect(ctx.t.calls[0].key).toBe("auth");
    }
  });

  test("d6e7f8a prefers payload error text for 400", () => {
    const ctx = base();
    const msg = getMutationErrorMessage({
      ...ctx,
      response: { status: 400 },
      payload: { error: "  Name too long  " },
    });
    expect(msg).toBe("Name too long");
    expect(ctx.t.calls).toHaveLength(0);
  });

  test("e7f8a9b falls back to validation message for 400 without error", () => {
    const ctx = base();
    const msg = getMutationErrorMessage({
      ...ctx,
      response: { status: 400 },
      payload: {},
    });
    expect(msg).toBe("Please check your input and try again.");
    expect(ctx.t.calls[0].key).toBe("validation");
  });

  test("f8a9b0c rate limit with numeric payload retryAfter uses ceil and min 1", () => {
    const ctx = base();
    getMutationErrorMessage({
      ...ctx,
      response: { status: 429 },
      payload: { retryAfter: 2.2 },
    });
    expect(ctx.t.calls[0].opts.seconds).toBe(3);
    expect(ctx.t.calls[0].opts.defaultValue).toBe(
      "Rate limit reached. Please wait {{seconds}} seconds and retry.",
    );

    const ctx2 = base();
    getMutationErrorMessage({
      ...ctx2,
      response: { status: 429 },
      payload: { retryAfter: 0.1 },
    });
    expect(ctx2.t.calls[0].opts.seconds).toBe(1);
  });

  test("a9b0c1d rate limit falls back to Retry-After header", () => {
    const ctx = base();
    const headers = new Headers({ "Retry-After": "7" });
    getMutationErrorMessage({
      ...ctx,
      response: { status: 429, headers },
      payload: {},
    });
    expect(ctx.t.calls[0].opts.seconds).toBe(7);
  });

  test("b0c1d2e rate limit without retry info uses plain message", () => {
    const ctx = base();
    const msg = getMutationErrorMessage({
      ...ctx,
      response: { status: 429, headers: new Headers() },
      payload: {},
    });
    expect(msg).toBe("Rate limit reached. Please wait and retry.");
    expect(ctx.t.calls[0].opts.seconds).toBeUndefined();
  });

  test("c1d2e3f status 504 uses timeout message", () => {
    const ctx = base();
    const msg = getMutationErrorMessage({
      ...ctx,
      response: { status: 504 },
      payload: {},
    });
    expect(msg).toBe(
      "The request timed out while contacting GitHub. Please retry.",
    );
    expect(ctx.t.calls[0].key).toBe("timeout");
  });

  test("d2e3f4a error text containing timed out uses timeout message regardless of status", () => {
    const ctx = base();
    const msg = getMutationErrorMessage({
      ...ctx,
      response: { status: 0 },
      payload: { error: "Request TIMED OUT upstream" },
    });
    expect(msg).toBe(
      "The request timed out while contacting GitHub. Please retry.",
    );
  });

  test("e3f4a5b status >= 500 uses server message", () => {
    const ctx = base();
    const msg = getMutationErrorMessage({
      ...ctx,
      response: { status: 503 },
      payload: {},
    });
    expect(msg).toBe("The server could not process the request. Please retry.");
    expect(ctx.t.calls[0].key).toBe("server");
  });

  test("f4a5b6c returns error text before falling back for other statuses", () => {
    const ctx = base();
    const msg = getMutationErrorMessage({
      ...ctx,
      response: { status: 404 },
      payload: { error: "Not found here" },
    });
    expect(msg).toBe("Not found here");
    expect(ctx.t.calls).toHaveLength(0);
  });

  test("a5b6c7d uses fallback t with defaultValue for unknown status", () => {
    const ctx = base({ fallbackDefaultValue: "Custom default" });
    const msg = getMutationErrorMessage({
      ...ctx,
      response: { status: 0 },
      payload: {},
    });
    expect(msg).toBe("Custom default");
    expect(ctx.t.calls[0]).toEqual({
      key: "fallback",
      opts: { defaultValue: "Custom default" },
    });
  });

  test("b6c7d8a handles missing response and non-string payload error", () => {
    const ctx = base();
    const msg = getMutationErrorMessage({
      ...ctx,
      response: undefined,
      payload: { error: 42 },
    });
    expect(ctx.t.calls[0].key).toBe("fallback");
    expect(msg).toBe("Something went wrong");
  });
});

describe("metrics", () => {
  test("c7d8a9b recordRequest accumulates counts, durations and buckets", () => {
    resetMetrics();
    recordRequest("/api/issues", "POST", 201, 5);
    recordRequest("/api/issues", "POST", 201, 30);
    recordRequest("/api/issues", "POST", 201, 9000);
    recordRequest("/api/issues", "POST", 400, 10);

    const { requests } = getMetrics();
    expect(requests).toHaveLength(2);

    const ok = requests.find((r) => r.status === 201);
    expect(ok.count).toBe(3);
    expect(ok.durations).toEqual([5, 30, 9000]);
    expect(ok.buckets).toEqual({ 10: 1, 50: 1, 10000: 1 });
    expect(ok.percentiles).toEqual({ p50: 30, p95: 9000, p99: 9000 });

    const bad = requests.find((r) => r.status === 400);
    expect(bad).toMatchObject({
      route: "/api/issues",
      method: "POST",
      status: 400,
      count: 1,
      buckets: { 10: 1 },
    });
  });

  test("d8a9b0c buckets above the largest duration get sentinel bucket", () => {
    resetMetrics();
    recordRequest("/api/x", "GET", 200, 50000);
    expect(getMetrics().requests[0].buckets).toEqual({ 10001: 1 });
  });

  test("e9b0c1d percentiles are zero for empty metrics", () => {
    resetMetrics();
    expect(getMetrics()).toEqual({
      requests: [],
      errors: [],
      timestamp: expect.any(String),
    });
  });

  test("f0c1d2e recordError increments per route and errorType", () => {
    resetMetrics();
    recordError("/api/issues", "ValidationError");
    recordError("/api/issues", "ValidationError");
    recordError("/api/comments", "ValidationError");
    const { errors } = getMetrics();
    expect(errors).toEqual([
      { route: "/api/issues", errorType: "ValidationError", count: 2 },
      { route: "/api/comments", errorType: "ValidationError", count: 1 },
    ]);
  });

  test("a1d2e3f resetMetrics clears the store", () => {
    resetMetrics();
    recordRequest("/api/a", "GET", 200, 1);
    recordError("/api/a", "Error");
    resetMetrics();
    expect(getMetrics().requests).toEqual([]);
    expect(getMetrics().errors).toEqual([]);
  });

  test("b2e3f4a withMetrics records request on handler success", async () => {
    resetMetrics();
    const handler = vi.fn(async () => "ok");
    const wrapped = withMetrics(handler);
    const res = { statusCode: 201 };
    await expect(
      wrapped({ url: "/api/issues", method: "POST" }, res),
    ).resolves.toBe("ok");
    expect(handler).toHaveBeenCalledOnce();
    const { requests } = getMetrics();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      route: "/api/issues",
      method: "POST",
      status: 201,
      count: 1,
    });
    expect(requests[0].durations[0]).toBeGreaterThanOrEqual(0);
  });

  test("c3f4a5b withMetrics defaults route, method and status", async () => {
    resetMetrics();
    await withMetrics(async () => 1)(undefined, undefined);
    const { requests } = getMetrics();
    expect(requests[0]).toMatchObject({
      route: "unknown",
      method: "UNKNOWN",
      status: 200,
      count: 1,
    });
  });

  test("d4a5b6c withMetrics records error metric and rethrows", async () => {
    resetMetrics();
    const failure = new TypeError("kaboom");
    const wrapped = withMetrics(async () => {
      throw failure;
    });
    await expect(
      wrapped({ url: "/api/comments", method: "PUT" }, { statusCode: 418 }),
    ).rejects.toBe(failure);

    const { requests, errors } = getMetrics();
    expect(requests[0]).toMatchObject({
      route: "/api/comments",
      method: "PUT",
      status: 418,
      count: 1,
    });
    expect(errors[0]).toEqual({
      route: "/api/comments",
      errorType: "TypeError",
      count: 1,
    });
  });

  test("e5b6c7d withMetrics uses 500 status when response is missing on throw", async () => {
    resetMetrics();
    const wrapped = withMetrics(async () => {
      throw new RangeError("nope");
    });
    await expect(wrapped({ url: "/api/x" })).rejects.toBeInstanceOf(RangeError);
    expect(getMetrics().requests[0]).toMatchObject({
      route: "/api/x",
      method: "UNKNOWN",
      status: 500,
    });
    expect(getMetrics().errors[0].errorType).toBe("RangeError");
  });

  test("f6c7d8a withMetrics uses Error name fallback when error has no name", async () => {
    resetMetrics();
    const wrapped = withMetrics(() => {
      throw "plain string failure";
    });
    await expect(wrapped({ url: "/api/y", method: "DELETE" })).rejects.toBe(
      "plain string failure",
    );
    expect(getMetrics().errors[0]).toEqual({
      route: "/api/y",
      errorType: "Error",
      count: 1,
    });
  });
});
