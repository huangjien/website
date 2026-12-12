import { expect, test, vi } from "vitest";
import { getArticleKey } from "@/lib/articleKey";
import { parseBacklogSafe } from "@/lib/backlogParser";
import { formatUnixTime } from "@/lib/format";
import { sanitizeMarkdown } from "@/lib/markdown-utils";
import { getMetrics, recordRequest, resetMetrics } from "@/lib/metrics";
import { checkRateLimit, cleanupRateLimitMap } from "@/lib/rateLimit";
import { hashCode } from "@/lib/Requests";
import { fetchAdminResource } from "@/lib/useAdminResource";

test("C01 different articles always get different keys", () => {
  expect(getArticleKey({ id: 1, title: "a" })).not.toBe(
    getArticleKey({ number: 1, title: "b" }),
  );
});
test("C02 a title fallback never collides with the accordion close value", () => {
  expect(getArticleKey({ title: "" })).not.toBe("");
});
test("C03 backlog rejects malformed list entries", () => {
  expect(parseBacklogSafe("ideas:\n  - bad").error).toBeTruthy();
});
test("C04 a backlog body's id cannot replace the list header id", () => {
  expect(parseBacklogSafe("ideas:\n  - id: a\n    id: b").ideas[0].id).toBe(
    "a",
  );
});
test("C05 LF and CRLF documents are equivalent", () => {
  const lf = "ideas:\n  - id: a\n";
  expect(parseBacklogSafe(lf.replaceAll("\n", "\r\n"))).toEqual(
    parseBacklogSafe(lf),
  );
});
test("C06 malformed quoted ids are rejected", () => {
  expect(parseBacklogSafe('ideas:\n  - id: "abc').error).toBeTruthy();
});
test("C07 Markdown cleanup preserves double-backtick code spans", () => {
  const once = sanitizeMarkdown("``https://example.test``");
  expect(once).toBe("``https://example.test``");
  expect(sanitizeMarkdown(once)).toBe(once);
});
test("C08 formatting invalid timestamps returns the documented sentinel", () => {
  expect(formatUnixTime(8640000000001)).toBe("-");
});
test("C09 legacy hashes are deterministic even when values collide", () => {
  expect(hashCode("Aa")).toBe(hashCode("Aa"));
  expect(hashCode("Aa")).toBe(hashCode("BB"));
});
test("C10 previous metric reports remain snapshots after new requests", () => {
  resetMetrics();
  recordRequest("/", "GET", 200, 1);
  const [report] = getMetrics().requests;
  recordRequest("/", "GET", 200, 2);
  expect(Object.values(report.buckets).reduce((a, b) => a + b, 0)).toBe(
    report.count,
  );
});
test("C11 p95 covers at least 95 percent of observations", () => {
  resetMetrics();
  for (const ms of [1, 1000]) recordRequest("/", "GET", 200, ms);
  const [report] = getMetrics().requests;
  expect(
    report.durations.filter((d) => d <= report.percentiles.p95).length /
      report.count,
  ).toBeGreaterThanOrEqual(0.95);
});
test("C12 scheduled cleanup preserves the one-hour quota", () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(3540000);
  for (let i = 0; i < 10; i++)
    expect(checkRateLimit("hour", 10, 3600000).allowed).toBe(true);
  now.mockReturnValue(3600000);
  cleanupRateLimitMap();
  expect(checkRateLimit("hour", 10, 3600000).allowed).toBe(false);
});
test("C13 a full bucket reports the earliest next admission time", () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(0);
  checkRateLimit("reset", 2, 60000);
  now.mockReturnValue(1);
  const full = checkRateLimit("reset", 2, 60000);
  expect(full.resetAt).toBe(checkRateLimit("reset", 2, 60000).resetAt);
});
test("C14 JSON false is preserved as an admin request body", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", fetch);
  await fetchAdminResource("example", { method: "POST", body: false });
  expect(fetch.mock.calls[0][1].body).toBe("false");
});

test("C22 a buffered response can share the request deadline", async () => {
  const { fetchWithTimeout } = await import("@/lib/fetchWithTimeout");
  vi.useFakeTimers();
  try {
    vi.stubGlobal(
      "fetch",
      async (_, { signal }) =>
        new Response(
          new ReadableStream({
            start(controller) {
              signal.addEventListener(
                "abort",
                () => controller.error(signal.reason),
                { once: true },
              );
            },
          }),
        ),
    );
    const outcome = fetchWithTimeout(
      "https://example.test",
      {},
      100,
      (response) => response.text(),
    ).catch((error) => error.name);
    await vi.advanceTimersByTimeAsync(100);
    expect(await outcome).toBe("AbortError");
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("C23 successful empty responses work with the data client default parser", async () => {
  const { dataApiFetch } = await import("@/lib/dataApiClient");
  vi.stubEnv("DATA_API_TOKEN", "fixture");
  vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
  await expect(
    dataApiFetch("/example", { method: "DELETE" }),
  ).resolves.toBeNull();
});

test("C24 the stale threshold agrees with freshness for sub-day timestamps", async () => {
  const { modelPrices, freshness } = await import("@/config/modelPrices");
  const updated = Date.parse(modelPrices.updated);
  const verified = new Date(updated - 30 * 86400000 - 1).toISOString();
  const stale = (updated - Date.parse(verified)) / 86400000 > 30;
  expect(freshness({ verified }) !== "ok").toBe(stale);
});

test("C25 a write is delivered at most once if a binding loses the response", async () => {
  const { dataApiFetch } = await import("@/lib/dataApiClient");
  vi.stubEnv("DATA_API_TOKEN", "fixture");
  const effects = [];
  const context = Symbol.for("__cloudflare-context__");
  vi.stubGlobal(context, {
    env: {
      DATA_API: {
        fetch: async (_, opts) => {
          effects.push(opts.body);
          throw new Error("response lost after application");
        },
      },
    },
  });
  vi.stubGlobal("fetch", async (_, opts) => {
    effects.push(opts.body);
    return Response.json({ ok: true });
  });
  await expect(
    dataApiFetch("/example", {
      method: "POST",
      body: { title: "example" },
    }),
  ).rejects.toMatchObject({ status: 502 });
  expect(effects).toHaveLength(1);
});

test("C30 whitespace-only Google credentials never enable the provider", async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("GOOGLE_CLIENT_ID", " ");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", " ");
  const { authOptions } = await import("@/pages/api/auth/[...nextauth]");
  expect(authOptions.providers.map((p) => p.id)).not.toContain("google");
});

test("C31 folded backlog scalars join adjacent prose lines with a space", () => {
  const { ideas } = parseBacklogSafe(
    "ideas:\n  - id: a\n    note: >\n      one\n      two",
  );
  expect(ideas[0].note.trim()).toBe("one two");
});
