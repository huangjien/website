import * as fc from "fast-check";
import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/fetchWithTimeout", () => ({ fetchWithTimeout: vi.fn() }));
vi.mock("@/lib/githubIssues", () => ({ fetchAllGitHubIssues: vi.fn() }));
vi.mock("@/lib/rateLimit", () => ({ checkRateLimit: vi.fn() }));
vi.mock("@/lib/metrics", () => ({
  recordRequest: vi.fn(),
  recordError: vi.fn(),
}));
import { getServerSession } from "next-auth/next";
import { fetchAllGitHubIssues } from "@/lib/githubIssues";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { checkRateLimit } from "@/lib/rateLimit";
import { recordRequest } from "@/lib/metrics";
import issues from "@/pages/api/issues";

beforeEach(() => {
  vi.stubEnv("GITHUB_TOKEN", "test-token");
  vi.stubEnv("GITHUB_REPO", "https://example.test/repos/test/site");
  for (const level of ["info", "warn", "error"])
    vi.spyOn(console, level).mockImplementation(() => {});
  getServerSession.mockResolvedValue({ user: { name: "editor" } });
  checkRateLimit.mockReturnValue({
    allowed: true,
    remaining: 9,
    resetAt: Date.now() + 3_600_000,
  });
  fetchAllGitHubIssues.mockReset();
  fetchWithTimeout.mockReset();
  recordRequest.mockClear();
});

async function request({ method = "GET", query = {}, body } = {}) {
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
  await issues({ headers: {}, method, query, body }, res);
  return res;
}

test("b4e1c58 the route refuses to serve without its two environment pins", async () => {
  vi.stubEnv("GITHUB_TOKEN", "");
  const noToken = await request();
  expect(noToken.statusCode).toBe(500);
  expect(noToken.body).toEqual({
    error: "GitHub token not configured",
    details: null,
  });
  expect(fetchAllGitHubIssues).not.toHaveBeenCalled();

  vi.stubEnv("GITHUB_TOKEN", "test-token");
  vi.stubEnv("GITHUB_REPO", "");
  const noRepo = await request();
  expect(noRepo.statusCode).toBe(500);
  expect(noRepo.body).toEqual({
    error: "GitHub repository not configured",
    details: null,
  });
  expect(fetchAllGitHubIssues).not.toHaveBeenCalled();
});

test("c8f2a06 writes and reads are locked to GET and POST", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"),
      async (method) => {
        const res = await request({ method });
        expect(res.statusCode).toBe(405);
        expect(res.body).toEqual({
          error: "Method Not Allowed",
          details: null,
        });
        expect(res.headers.Allow).toBe("GET, POST");
      },
    ),
  );
});

test("d9a3b77 an exhausted mutation budget answers 429 with reset headers", async () => {
  const resetAt = Date.now() + 1_800_000;
  checkRateLimit.mockReturnValueOnce({
    allowed: false,
    remaining: 0,
    resetAt,
  });
  const res = await request({
    method: "POST",
    body: { title: "late issue" },
  });
  expect(res.statusCode).toBe(429);
  expect(res.headers["X-RateLimit-Limit"]).toBe("10");
  expect(res.headers["X-RateLimit-Remaining"]).toBe("0");
  expect(Number(res.headers["X-RateLimit-Reset"])).toBe(resetAt);
  expect(res.body.retryAfter).toBeGreaterThanOrEqual(1);
  expect(fetchWithTimeout).not.toHaveBeenCalled();
  expect(recordRequest).toHaveBeenCalledWith(
    "/api/issues",
    "POST",
    429,
    expect.any(Number),
  );
});

test("e1c4d92 each validation branch fails distinctly before GitHub is touched", async () => {
  const cases = [
    { title: "x".repeat(201), error: "Title must be 200 characters or less" },
    { title: "ok", body: 42, error: "Body must be a string" },
    {
      title: "ok",
      body: "x".repeat(65_537),
      error: "Body must be 65536 characters or less",
    },
    { title: "ok", labels: "blog", error: "Labels must be an array" },
    {
      title: "ok",
      labels: ["   "],
      error: "Each label must be a non-empty string of 50 characters or less",
    },
    {
      title: "ok",
      labels: ["x".repeat(51)],
      error: "Each label must be a non-empty string of 50 characters or less",
    },
  ];
  for (const body of cases) {
    const res = await request({ method: "POST", body });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe(body.error);
    expect(fetchWithTimeout).not.toHaveBeenCalled();
    fetchWithTimeout.mockClear();
  }
  const overflow = await request({
    method: "POST",
    body: {
      title: "ok",
      labels: Array.from({ length: 21 }, (_, i) => `label-${i}`),
    },
  });
  expect(overflow.statusCode).toBe(400);
  expect(overflow.body.error).toBe("Maximum 20 labels allowed, including blog");
  expect(fetchWithTimeout).not.toHaveBeenCalled();
});

test("f5d8e30 a successful create reports telemetry and authenticates GitHub", async () => {
  fetchWithTimeout.mockResolvedValueOnce(Response.json({ number: 7 }));
  const res = await request({
    method: "POST",
    body: { title: " wired ", body: "  text  ", labels: ["blog", "Blog"] },
  });
  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual({ number: 7 });
  const [url, options] = fetchWithTimeout.mock.calls[0];
  expect(url).toBe("https://example.test/repos/test/site/issues");
  expect(options.method).toBe("POST");
  expect(options.headers.Authorization).toBe("token test-token");
  expect(options.headers.Accept).toBe("application/vnd.github+json");
  expect(JSON.parse(options.body)).toEqual({
    title: "wired",
    body: "text",
    labels: ["blog"],
  });
  expect(recordRequest).toHaveBeenCalledWith(
    "/api/issues",
    "POST",
    200,
    expect.any(Number),
  );
});

test("a6b9e41 GET pages through the list helper with the public cache policy", async () => {
  fetchAllGitHubIssues.mockResolvedValueOnce([
    { number: 1 },
    { number: 2, comments: 3 },
  ]);
  const res = await request();
  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual([{ number: 1 }, { number: 2, comments: 3 }]);
  expect(res.headers["Cache-Control"]).toBe(
    "public, s-maxage=60, stale-while-revalidate=300",
  );
  expect(fetchAllGitHubIssues).toHaveBeenCalledTimes(1);
  expect(fetchWithTimeout).not.toHaveBeenCalled();
});

test("b7c2d95 a non-array upstream answer passes through uncacheable", async () => {
  fetchAllGitHubIssues.mockResolvedValueOnce({ error: "rate limited" });
  const res = await request();
  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual({ error: "rate limited" });
  expect(res.headers["Cache-Control"]).toBeUndefined();
});

test("c3e8f61 an aborted upstream read becomes a 504 without mutation telemetry", async () => {
  fetchAllGitHubIssues.mockRejectedValueOnce(
    Object.assign(new Error("aborted"), { name: "AbortError" }),
  );
  const res = await request();
  expect(res.statusCode).toBe(504);
  expect(res.body).toEqual({
    error: "Upstream request timed out",
    details: null,
  });
  expect(recordRequest).not.toHaveBeenCalled();
});
