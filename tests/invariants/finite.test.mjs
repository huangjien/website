import { expect, test, vi } from "vitest";
import {
  capabilityChains,
  modelPrices,
  roleRoutes,
  priceStats,
  sortedPrices,
  freshness,
} from "@/config/modelPrices";
import { validSegment } from "@/lib/dataApiRoutes";
import { checkRateLimit, cleanupRateLimitMap } from "@/lib/rateLimit";
import { validSegment as workerSegment } from "../../services/data-api/policy.mjs";

vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));

test("F1 proxy and worker segment predicates agree for every UTF-16 unit at start and after a prefix", () => {
  for (let code = 0; code <= 65535; code++) {
    const char = String.fromCharCode(code);
    const allowed = code >= 32 && code !== 127 && char !== "/" && char !== "\\";
    for (const segment of [char, "x" + char]) {
      const expected = allowed && !segment.startsWith(".");
      if (
        validSegment(segment) !== expected ||
        workerSegment(segment) !== expected
      )
        throw new Error(
          "Segment mismatch at " + code + " in " + JSON.stringify(segment),
        );
    }
  }
  expect([validSegment(""), workerSegment("")]).toEqual([false, false]);
});

test("F2 role runs are maximal, preserve order, and resolve both models", () => {
  const { roles, models } = modelPrices.llm;
  expect(roleRoutes.flatMap((r) => r.roles)).toEqual(Object.keys(roles));
  let previous = null;
  for (const { roles: group, chain } of roleRoutes) {
    expect(group.length).toBeGreaterThan(0);
    const names = chain.map((step) => step.provider);
    expect(names).not.toEqual(previous);
    previous = names;
    for (const role of group)
      expect(names).toEqual([roles[role].primary, roles[role].fallback]);
    for (const { provider, model } of chain) {
      expect(model).toBeTruthy();
      expect(model).toBe(models.chat[provider]);
    }
  }
});

test("F3 each price belongs to one chain and every TTS availability mask preserves configured order", () => {
  const prices = modelPrices.prices;
  const combined = capabilityChains.flatMap((c) => c.steps);
  expect(combined).toHaveLength(prices.length);
  for (const entry of prices) {
    expect(combined.filter((p) => p === entry)).toHaveLength(1);
    expect(sortedPrices.filter((p) => p === entry)).toHaveLength(1);
  }
  for (const { capability, steps } of capabilityChains) {
    expect(steps.every((p) => p.capability === capability)).toBe(true);
    if (capability !== "tts") continue;
    const order = prices.filter((p) => p.capability === "tts");
    expect(order.at(-1).provider).toBe("edge");
    for (let mask = 0; mask < 2 ** order.length; mask++) {
      const subset = order.filter((_, index) => mask & (1 << index));
      expect(steps.filter((entry) => subset.includes(entry))).toEqual(subset);
    }
  }
});

test("F4 price counts reconcile with displayed freshness for every current entry", () => {
  const prices = modelPrices.prices;
  const verified = prices.filter((p) => !p.pending);
  for (const p of verified)
    expect(Number.isFinite(Date.parse(p.verified))).toBe(true);
  expect(priceStats).toEqual({
    total: prices.length,
    verified: verified.length,
    pending: prices.length - verified.length,
    stale: verified.filter((p) => freshness(p) !== "ok").length,
  });
});

test("F5 all length-five traces over two clients, time advance and cleanup obey the one-minute quota", () => {
  const clock = vi.spyOn(Date, "now");
  try {
    for (let trace = 0; trace < 4 ** 5; trace++) {
      let now = 0;
      const accepted = [[], []];
      for (let step = 0; step < 5; step++) {
        const action = (trace >> (2 * step)) & 3;
        clock.mockReturnValue(now);
        if (action === 2) {
          now += 30000;
          continue;
        }
        if (action === 3) {
          cleanupRateLimitMap();
          continue;
        }
        const history = accepted[action];
        const count = history.filter((t) => now - t < 60000).length;
        const actual = checkRateLimit(trace + ":" + action, 2, 60000);
        expect(actual.allowed).toBe(count < 2);
        if (actual.allowed) history.push(now);
        expect(actual.remaining).toBe(Math.max(0, 1 - count));
      }
      clock.mockReturnValue(now + 60000);
      cleanupRateLimitMap();
    }
  } finally {
    clock.mockRestore();
  }
});

test("F7 every nonempty path over two components to depth four is preserved with multiplicity", async () => {
  const { buildTree } = await import("@/components/admin/FileTree");
  const paths = [];
  for (let n = 1; n < 32; n++)
    if (n > 1) paths.push(n.toString(2).slice(1).split("").join("/"));
  const items = [...paths, ...paths].map((path, id) => ({ path, id }));
  const seen = [];
  function visit(node, prefix) {
    for (const item of node.files) {
      expect(item.path.split("/").slice(0, -1)).toEqual(prefix);
      seen.push(item.id);
    }
    for (const [folder, child] of node.folders)
      visit(child, [...prefix, folder]);
  }
  visit(buildTree(items), []);
  expect(seen.sort((a, b) => a - b)).toEqual(items.map((i) => i.id));
});

test("F8 every accepted page size survives URL serialization unchanged", async () => {
  const { dataApiFetch } = await import("@/lib/dataApiClient");
  vi.stubEnv("DATA_API_TOKEN", "fixture");
  vi.stubEnv("DATA_API_BASE_URL", "https://example.test/api/");
  const fetch = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", fetch);
  for (let limit = 1; limit <= 500; limit++) {
    const after = "é &+/" + limit;
    await dataApiFetch("assets", { params: { limit, after } });
    const url = new URL(fetch.mock.calls.at(-1)[0]);
    expect(url.searchParams.get("limit")).toBe(String(limit));
    expect(url.searchParams.get("after")).toBe(after);
  }
});

test("F9 pending is exactly the absence of a numeric price, including the free tier", () => {
  for (const entry of modelPrices.prices) {
    expect(Boolean(entry.pending)).toBe(!Number.isFinite(entry.price));
    if (!entry.pending) expect(entry.price).toBeGreaterThanOrEqual(0);
  }
});

test("F10 all one-byte separators and conventional filename cases preserve the last extension", async () => {
  const { projectMediaType } =
    await import("../../services/data-api/policy.mjs");
  for (let code = 0; code <= 255; code++) {
    const prefix = "dir.v1/file" + String.fromCharCode(code);
    for (const suffix of ["json", "JSON", "Json"]) {
      expect(projectMediaType(prefix + "." + suffix)).toBe("application/json");
    }
  }
});

test("F11 every subset of seven API methods accepts exactly its members", async () => {
  const { ensureMethod } = await import("@/lib/apiClient");
  const methods = ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"];
  for (let mask = 0; mask < 2 ** methods.length; mask++) {
    const allowed = methods.filter((_, i) => mask & (1 << i));
    for (const [index, method] of methods.entries()) {
      const res = {
        setHeader(key, value) {
          this[key] = value;
        },
        status(code) {
          this.code = code;
          return this;
        },
        json() {},
      };
      const member = Boolean(mask & (1 << index));
      expect(ensureMethod({ method }, res, allowed)).toBe(member);
      expect(res.code).toBe(member ? undefined : 405);
      expect(res.Allow).toBe(member ? undefined : allowed.join(", "));
    }
  }
});
