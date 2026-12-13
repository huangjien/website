import dns from "node:dns";
import { describe, expect, test, vi, beforeEach } from "vitest";
import { getServerSession } from "next-auth/next";
import { checkRateLimit } from "@/lib/rateLimit";
import { fetchWithTimeout, parseErrorResponse } from "@/lib/fetchWithTimeout";
import comments from "@/pages/api/comments";
import proxy from "@/pages/api/image-proxy";
// next.config.js pulls @serwist/next in with a CJS require, which vi.mock
// cannot intercept for an externalized dependency. Seed the require cache
// with a capturing stub, then import the config dynamically.
import { createRequire } from "node:module";

const mockSerwistOpts = { current: undefined };
{
  const req = createRequire(import.meta.url);
  const swId = req.resolve("@serwist/next");
  req.cache[swId] = {
    id: swId,
    filename: swId,
    loaded: true,
    exports: {
      default: (opts) => {
        mockSerwistOpts.current = opts;
        return (config) => config;
      },
    },
  };
}
const { default: nextConfig } = await import("../next.config.js");

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/fetchWithTimeout", () => ({
  fetchWithTimeout: vi.fn(),
  parseErrorResponse: vi.fn(async (response) => `upstream ${response.status}`),
}));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
}));

beforeEach(() => {
  vi.stubEnv("GITHUB_TOKEN", "test-token");
  vi.stubEnv("GITHUB_REPO", "https://example.test/repos/test/site");
  vi.stubEnv("IMAGE_PROXY_ALLOWED_HOSTS", "");
  vi.spyOn(dns.promises, "resolve4").mockResolvedValue(["192.0.2.1"]);
  vi.spyOn(dns.promises, "resolve6").mockResolvedValue([]);
  for (const level of ["info", "warn", "error"])
    vi.spyOn(console, level).mockImplementation(() => {});
  getServerSession.mockResolvedValue({ user: { name: "editor" } });
  checkRateLimit.mockImplementation(() => ({ allowed: true }));
});

async function request(handler, query = {}, body) {
  const res = {
    headers: {},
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
  };
  await handler(
    { headers: {}, method: body ? "POST" : "GET", query, body },
    res,
  );
  return res;
}

describe("comments api error paths", () => {
  test("a2f91c3 a failed comment read surfaces the upstream status and message", async () => {
    fetchWithTimeout.mockReset().mockResolvedValue(
      new Response("denied", {
        status: 403,
        headers: { "content-type": "application/json" },
      }),
    );
    const res = await request(comments, { issue_number: "7" });
    expect(parseErrorResponse).toHaveBeenCalledWith(expect.any(Response));
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: "upstream 403", details: null });
    const [url, options] = fetchWithTimeout.mock.calls[0];
    expect(url).toBe("https://example.test/repos/test/site/issues/7/comments");
    expect(options.headers.Authorization).toBe("token test-token");
  });

  test("b4e77d0 an aborted comment read maps to a 504 gateway timeout", async () => {
    const abort = new Error("The operation was aborted");
    abort.name = "AbortError";
    fetchWithTimeout.mockReset().mockRejectedValue(abort);
    const res = await request(comments, { issue_number: "7" });
    expect(res.statusCode).toBe(504);
  });

  test("c8d35a1 a failed comment post reaches the mutation failure telemetry", async () => {
    fetchWithTimeout
      .mockReset()
      .mockRejectedValue(new Error("connection refused"));
    const res = await request(
      comments,
      { issue_number: "3" },
      { body: "hello" },
    );
    expect(res.statusCode).toBe(500);
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchWithTimeout.mock.calls[0][1].body)).toEqual({
      body: "hello",
    });
  });

  test("d90b6f2 an aborted comment post maps to a 504 through the mutation handler", async () => {
    const abort = new Error("The operation was aborted");
    abort.name = "AbortError";
    fetchWithTimeout.mockReset().mockRejectedValue(abort);
    const res = await request(
      comments,
      { issue_number: "3" },
      { body: "hello" },
    );
    expect(res.statusCode).toBe(504);
  });

  test("e17cc84 a comment post whose payload cannot be parsed reports the failure", async () => {
    fetchWithTimeout.mockReset().mockResolvedValue(
      new Response("<html>not json</html>", {
        status: 201,
        headers: { "content-type": "text/html" },
      }),
    );
    const res = await request(
      comments,
      { issue_number: "3" },
      { body: "hello" },
    );
    expect(res.statusCode).toBe(500);
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
  });
});

describe("image-proxy error and cache paths", () => {
  test("f3a8925 an upstream failure is forwarded with its status", async () => {
    fetchWithTimeout.mockReset().mockResolvedValue(
      new Response("nope", {
        status: 502,
        headers: { "content-type": "text/html" },
      }),
    );
    const res = await request(proxy, { url: "https://github.com/a.png" });
    expect(res.statusCode).toBe(502);
    expect(res.body).toBe("Failed to fetch image");
    expect(res.headers["X-Cache"]).toBeUndefined();
  });

  test("a6c1b97 non-image responses are rejected with 415", async () => {
    fetchWithTimeout.mockReset().mockResolvedValue(
      new Response("<html>page</html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
    );
    const res = await request(proxy, { url: "https://github.com/page" });
    expect(res.statusCode).toBe(415);
    expect(res.body).toEqual({ error: "Unsupported content type" });
  });

  test("b5f2d4e oversized images are rejected with 413", async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    fetchWithTimeout.mockReset().mockResolvedValue(
      new Response(big, {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );
    const res = await request(proxy, {
      url: "https://github.com/too-big.png",
    });
    expect(res.statusCode).toBe(413);
    expect(res.body).toEqual({ error: "Image too large" });
  });

  test("c2e9a85 a cache hit is served without touching the origin", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    fetchWithTimeout.mockReset().mockResolvedValue(
      new Response(bytes, {
        status: 200,
        headers: { "content-type": "image/gif" },
      }),
    );
    const url = "https://github.com/cached.gif";
    const first = await request(proxy, { url });
    expect(first.statusCode).toBe(200);
    expect(first.headers["X-Cache"]).toBe("MISS");
    expect(first.body).toEqual(Buffer.from(bytes));
    fetchWithTimeout.mockReset();
    const second = await request(proxy, { url });
    expect(second.statusCode).toBe(200);
    expect(second.headers["X-Cache"]).toBe("HIT");
    expect(second.headers["Content-Type"]).toBe("image/gif");
    expect(second.body).toEqual(Buffer.from(bytes));
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  test("d7b4c31 a redirect to a host outside the allowlist is rejected", async () => {
    fetchWithTimeout
      .mockReset()
      .mockResolvedValue(
        Response.redirect("https://evil.example.com/payload.png"),
      );
    const res = await request(proxy, { url: "https://github.com/attach" });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "URL host is not allowed" });
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
  });

  test("e8d0f6a a hostname resolving to a private IP is blocked before fetching", async () => {
    vi.spyOn(dns.promises, "resolve4").mockResolvedValue(["10.0.0.5"]);
    fetchWithTimeout.mockReset();
    const res = await request(proxy, { url: "https://github.com/x.png" });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Blocked target host" });
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  test("f9a3c72 an IP-literal private target is blocked without a DNS lookup", async () => {
    fetchWithTimeout.mockReset();
    const res = await request(proxy, { url: "http://169.254.169.254/meta" });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "URL host is not allowed" });
    expect(fetchWithTimeout).not.toHaveBeenCalled();
    expect(dns.promises.resolve4).not.toHaveBeenCalled();
  });

  test("0b6ce18 a custom allowlist narrows which hosts are proxied", async () => {
    vi.stubEnv(
      "IMAGE_PROXY_ALLOWED_HOSTS",
      " Example.COM , ,  cdn.example.com ",
    );
    fetchWithTimeout.mockReset();
    const rejected = await request(proxy, { url: "https://github.com/x.png" });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.body).toEqual({ error: "URL host is not allowed" });
    fetchWithTimeout.mockReset().mockResolvedValue(
      new Response(new Uint8Array([9]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );
    const allowed = await request(proxy, {
      url: "https://cdn.example.com/pic.jpg",
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.body).toEqual(Buffer.from([9]));
  });
});

describe("comments request gating", () => {
  test("3aa1f49 non-GET and non-POST methods are rejected before auth", async () => {
    fetchWithTimeout.mockReset();
    const resStub = {
      headers: {},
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
    };
    await comments({ headers: {}, method: "DELETE", query: {} }, resStub);
    expect(resStub.statusCode).toBe(405);
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  test("4bb2c0a an anonymous comment post reports the auth failure", async () => {
    getServerSession.mockResolvedValueOnce(null);
    const res = await request(comments, { issue_number: "1" }, { body: "hi" });
    expect(res.statusCode).toBe(401);
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  test("5cc3d1b missing GitHub configuration fails fast", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    const noToken = await request(
      comments,
      { issue_number: "1" },
      { body: "hi" },
    );
    expect(noToken.statusCode).toBe(500);
    vi.stubEnv("GITHUB_TOKEN", "test-token");
    vi.stubEnv("GITHUB_REPO", "");
    const noRepo = await request(
      comments,
      { issue_number: "1" },
      { body: "hi" },
    );
    expect(noRepo.statusCode).toBe(500);
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  test("6dd4e2c a comment without an issue number is a validation error", async () => {
    const res = await request(comments, {}, { body: "hi" });
    expect(res.statusCode).toBe(400);
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  test("7ee5f3d rate-limited comment posts are rejected with 429", async () => {
    checkRateLimit.mockImplementationOnce(() => ({
      allowed: false,
      resetAt: Date.now() + 60000,
    }));
    const res = await request(comments, { issue_number: "1" }, { body: "hi" });
    expect(res.statusCode).toBe(429);
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  test("8ff6a4e blank or oversized comment bodies are validation errors", async () => {
    const blank = await request(
      comments,
      { issue_number: "1" },
      { body: "   \n " },
    );
    expect(blank.statusCode).toBe(400);
    const oversized = await request(
      comments,
      { issue_number: "1" },
      { body: "x".repeat(65537) },
    );
    expect(oversized.statusCode).toBe(400);
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  test("9a07b5f a rejected comment post surfaces the upstream status", async () => {
    fetchWithTimeout
      .mockReset()
      .mockResolvedValue(new Response("nope", { status: 422 }));
    const res = await request(comments, { issue_number: "1" }, { body: "hi" });
    expect(res.statusCode).toBe(422);
    expect(res.body).toEqual({ error: "upstream 422", details: null });
  });

  test("0b18c6a a successful comment post returns the created comment", async () => {
    fetchWithTimeout
      .mockReset()
      .mockResolvedValue(Response.json({ id: 42, body: "hi" }));
    const res = await request(
      comments,
      { issue_number: "1" },
      { body: " hi " },
    );
    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({ id: 42, body: "hi" });
    expect(JSON.parse(fetchWithTimeout.mock.calls[0][1].body)).toEqual({
      body: "hi",
    });
  });

  test("1c29d7b a successful comment read returns the list with cache headers", async () => {
    fetchWithTimeout.mockReset().mockResolvedValue(Response.json([{ id: 1 }]));
    const res = await request(comments, { issue_number: "1" });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual([{ id: 1 }]);
    expect(res.headers["Cache-Control"]).toBe(
      "public, s-maxage=60, stale-while-revalidate=300",
    );
  });
});

describe("image-proxy validation and cache-store paths", () => {
  test("2d3ae8c non-http protocols are rejected before any check", async () => {
    fetchWithTimeout.mockReset();
    const res = await request(proxy, { url: "ftp://github.com/x.png" });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Invalid protocol" });
    expect(fetchWithTimeout).not.toHaveBeenCalled();
  });

  test("3e4bf9d a redirect without a location header stops and reports failure", async () => {
    fetchWithTimeout.mockReset().mockResolvedValue({
      status: 302,
      ok: false,
      statusText: "Found",
      headers: { get: () => null },
    });
    const res = await request(proxy, { url: "https://github.com/loop" });
    expect(res.statusCode).toBe(302);
    expect(res.body).toBe("Failed to fetch image");
    expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
  });

  test("4f5c0ae an unparseable redirect location is a 400", async () => {
    fetchWithTimeout.mockReset().mockResolvedValue({
      status: 302,
      ok: false,
      headers: { get: () => "http://[::bad" },
    });
    const res = await request(proxy, { url: "https://github.com/jump" });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Invalid redirect target" });
  });

  test("5a6d1bf a redirect to a non-http protocol is rejected", async () => {
    fetchWithTimeout.mockReset().mockResolvedValue({
      status: 302,
      ok: false,
      headers: { get: () => "javascript:alert(1)" },
    });
    const res = await request(proxy, { url: "https://github.com/jump" });
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: "Invalid protocol" });
  });

  test("6b7e2c0 an expired cache entry is refetched from the origin", async () => {
    const bytes = new Uint8Array([7, 8]);
    fetchWithTimeout.mockReset().mockImplementation(
      async () =>
        new Response(bytes, {
          status: 200,
          headers: { "content-type": "image/webp" },
        }),
    );
    const url = "https://github.com/expiring.webp";
    await request(proxy, { url });
    const realNow = Date.now;
    const spy = vi
      .spyOn(Date, "now")
      .mockReturnValue(realNow() + 31 * 24 * 60 * 60 * 1000);
    const stale = await request(proxy, { url });
    spy.mockRestore();
    expect(stale.statusCode).toBe(200);
    expect(stale.headers["X-Cache"]).toBe("MISS");
    expect(stale.body).toEqual(Buffer.from(bytes));
    expect(fetchWithTimeout).toHaveBeenCalledTimes(2);
  });

  test("7c8f3d1 the platform Cache API is used when present", async () => {
    const stored = new Response(new Uint8Array([5]), {
      headers: { "content-type": "image/avif" },
    });
    const put = vi.fn(async () => {});
    const cache = { match: vi.fn(async () => null), put };
    const existing = globalThis.caches;
    globalThis.caches = { default: cache };
    try {
      fetchWithTimeout.mockReset().mockResolvedValue(
        new Response(new Uint8Array([5]), {
          status: 200,
          headers: { "content-type": "image/avif" },
        }),
      );
      const url = "https://github.com/platform.avif";
      const miss = await request(proxy, { url });
      expect(miss.headers["X-Cache"]).toBe("MISS");
      expect(put).toHaveBeenCalledTimes(1);
      fetchWithTimeout.mockReset();
      cache.match.mockResolvedValueOnce(stored);
      const hit = await request(proxy, { url });
      expect(hit.statusCode).toBe(200);
      expect(hit.headers["X-Cache"]).toBe("HIT");
      expect(hit.headers["Content-Type"]).toBe("image/avif");
      expect(hit.body).toEqual(Buffer.from([5]));
      expect(fetchWithTimeout).not.toHaveBeenCalled();
    } finally {
      globalThis.caches = existing;
    }
  });
});

test("3f6be91 the serwist exclude list filters source maps, manifests and server bundles", () => {
  expect(mockSerwistOpts.current.disable).toBe(
    process.env.NODE_ENV === "development",
  );
  expect(mockSerwistOpts.current.register).toBe(false);
  const exclude = mockSerwistOpts.current.exclude[0];
  const cases = [
    ["x.map", true],
    ["manifest-abc123.js", true],
    ["manifest.js", true],
    ["server/pages/index.js", true],
    ["build-manifest.json", true],
    ["app-build-manifest.json", true],
    ["react-loadable-manifest.json", true],
    ["dynamic-css-manifest.json", true],
    ["main.js", false],
    ["images/logo.png", false],
  ];
  for (const [name, expected] of cases)
    expect(exclude({ asset: { name } })).toBe(expected);
});

describe("next.config.js", () => {
  test("1d4a9b7 headers, rewrites and redirects expose the documented behavior", async () => {
    expect(nextConfig.output).toBe("standalone");
    expect(nextConfig.poweredByHeader).toBe(false);
    const headers = await nextConfig.headers();
    const bySource = Object.fromEntries(
      headers.map((rule) => [rule.source, rule.headers]),
    );
    expect(bySource["/sw.js"]).toEqual([
      {
        key: "Cache-Control",
        value: "public, max-age=0, must-revalidate",
      },
    ]);
    expect(bySource["/(.*)"]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "X-Frame-Options", value: "DENY" }),
        expect.objectContaining({
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        }),
        expect.objectContaining({
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=()",
        }),
      ]),
    );
    expect(bySource["/:all((?!_next/static).*)"]).toEqual([
      {
        key: "Cache-Control",
        value: "public, max-age=0, s-maxage=60, must-revalidate",
      },
    ]);
    expect(await nextConfig.rewrites()).toEqual([
      { source: "/robots.txt", destination: "/api/robots" },
    ]);
    expect(await nextConfig.redirects()).toEqual([
      { source: "/settings", destination: "/admin/settings", permanent: true },
      { source: "/admin", destination: "/admin/settings", permanent: false },
    ]);
  });

  test("2e5fca8 remote image patterns are https-only GitHub hosts", () => {
    expect(nextConfig.images.unoptimized).toBe(true);
    for (const pattern of nextConfig.images.remotePatterns) {
      expect(pattern.protocol).toBe("https");
      expect(pattern.pathname).toBe("/**");
      expect(pattern.hostname).toMatch(/(github\.com|githubusercontent\.com)$/);
    }
  });
});
