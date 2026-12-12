import { beforeEach, expect, test, vi } from "vitest";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import comments from "@/pages/api/comments";
import issues from "@/pages/api/issues";

vi.mock("next-auth/next", () => ({
  getServerSession: async () => ({ user: { name: "fixture" } }),
}));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/fetchWithTimeout", () => ({ fetchWithTimeout: vi.fn() }));

beforeEach(() => {
  vi.stubEnv("GITHUB_REPO", "https://example.test/repo");
  vi.stubEnv("GITHUB_TOKEN", "fixture");
  for (const level of ["info", "warn", "error"])
    vi.spyOn(console, level).mockImplementation(() => {});
  fetchWithTimeout
    .mockReset()
    .mockImplementation(async () => Response.json({ number: 1 }));
});

async function request(handler, body, query = {}) {
  const res = {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(value) {
      this.body = value;
    },
    json(value) {
      this.body = value;
    },
  };
  await handler(
    { method: body ? "POST" : "GET", headers: {}, body, query },
    res,
  );
  return res;
}

test("C15 at most twenty labels reach GitHub", async () => {
  const labels = Array.from({ length: 20 }, (_, i) => String(i));
  const res = await request(issues, { title: "fixture", labels });
  if (res.statusCode === 400) return;
  expect(res.statusCode).toBe(200);
  expect(
    JSON.parse(fetchWithTimeout.mock.calls[0][1].body).labels.length,
  ).toBeLessThanOrEqual(20);
});
test("C16 comment quota response reports the enforced limit", async () => {
  let accepted = 0;
  for (let i = 0; i <= 30; i++) {
    const res = await request(
      comments,
      { body: "fixture" },
      { issue_number: "1" },
    );
    if (res.statusCode === 429) {
      expect(Number(res.headers["X-RateLimit-Limit"])).toBe(accepted);
      return;
    }
    expect(res.statusCode).toBe(201);
    accepted++;
  }
  throw new Error("Quota did not fire");
});
test("C17 the first ten issues with comments are enriched even after empty rows", async () => {
  const data = Array.from({ length: 11 }, (_, i) => ({
    number: i + 1,
    comments: Number(i === 10),
  }));
  fetchWithTimeout
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(Response.json([{ body: "hello" }]));
  const res = await request(issues, null, { includeComments: "1" });
  expect(res.statusCode).toBe(200);
  expect(res.body[10].__comments).toEqual([{ body: "hello" }]);
});
test("C18 malformed non-string labels are always rejected with 400", async () => {
  const res = await request(issues, {
    title: "fixture",
    labels: [{ trim: 1 }],
  });
  expect(res.statusCode).toBe(400);
});

test("C27 encoded image query data survives the browser to proxy round trip", async () => {
  const { default: dns } = await import("node:dns");
  const { default: proxy } = await import("@/pages/api/image-proxy");
  vi.stubEnv("IMAGE_PROXY_ALLOWED_HOSTS", "");
  vi.spyOn(dns.promises, "resolve4").mockResolvedValue(["192.0.2.1"]);
  vi.spyOn(dns.promises, "resolve6").mockResolvedValue([]);
  const src = "https://github.com/image.png?caption=one%26two";
  const url = new URLSearchParams("url=" + encodeURIComponent(src)).get("url");
  fetchWithTimeout.mockResolvedValueOnce(
    new Response("fixture", { headers: { "Content-Type": "image/png" } }),
  );
  const res = await request(proxy, null, { url });
  expect(res.statusCode).toBe(200);
  expect(fetchWithTimeout.mock.calls[0][0]).toBe(src);
});

test("C28 published labels are unique ignoring case", async () => {
  const res = await request(issues, {
    title: "fixture",
    labels: ["News", "news"],
  });
  expect(res.statusCode).toBe(200);
  const { labels } = JSON.parse(fetchWithTimeout.mock.calls[0][1].body);
  expect(new Set(labels.map((s) => s.toLowerCase())).size).toBe(labels.length);
});
