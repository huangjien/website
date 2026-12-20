import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  fetchAllGitHubIssues,
  parseNextPageUrl,
} from "../src/lib/githubIssues";

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));

/**
 * GitHub answers the issues list one page per call and points at the
 * next page with a `Link` header. `fetchAllGitHubIssues` must follow
 * that chain and stop on its own.
 */

function pageResponse(issues, linkHeader) {
  const headers = new Headers();
  if (linkHeader) headers.set("Link", linkHeader);
  return new Response(JSON.stringify(issues), {
    status: 200,
    headers,
  });
}

let fetchCalls;
beforeEach(() => {
  fetchCalls = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("parseNextPageUrl extracts the rel=next URL and rejects the rest", () => {
  expect(
    parseNextPageUrl(
      '<https://api.github.com/repos/x/y/issues?page=2>; rel="next", <https://api.github.com/repos/x/y/issues?page=9>; rel="last"',
    ),
  ).toBe("https://api.github.com/repos/x/y/issues?page=2");
  expect(
    parseNextPageUrl(
      '<https://api.github.com/repos/x/y/issues?page=9>; rel="last"',
    ),
  ).toBeNull();
  expect(parseNextPageUrl(null)).toBeNull();
  expect(parseNextPageUrl(undefined)).toBeNull();
});

test("a single page with no Link header yields that page's issues", async () => {
  let seenInit;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, init) => {
      fetchCalls.push(url);
      seenInit = init;
      return pageResponse([{ number: 1 }, { number: 2 }]);
    }),
  );
  const issues = await fetchAllGitHubIssues(
    "https://api.github.com/repos/x/y/issues",
    {
      headers: { Accept: "application/vnd.github+json" },
    },
  );
  expect(issues).toEqual([{ number: 1 }, { number: 2 }]);
  expect(fetchCalls[0]).toBe(
    "https://api.github.com/repos/x/y/issues?per_page=100",
  );
  expect(seenInit.headers.Accept).toBe("application/vnd.github+json");
});

test("follows the Link header chain until GitHub stops paging", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      fetchCalls.push(url);
      const page = new URL(url).searchParams.get("page");
      const n = Number(page || 1);
      const next =
        n < 3 ? `https://api.github.com/repos/x/y/issues?page=${n + 1}` : null;
      const link = next
        ? `<${next}>; rel="next", <https://api.github.com/repos/x/y/issues?page=9>; rel="last"`
        : undefined;
      return pageResponse(
        Array.from({ length: n === 3 ? 50 : 100 }, (_, i) => ({
          number: (n - 1) * 100 + i + 1,
        })),
        link,
      );
    }),
  );
  const issues = await fetchAllGitHubIssues(
    "https://api.github.com/repos/x/y/issues",
  );
  expect(fetchCalls).toHaveLength(3);
  expect(issues).toHaveLength(250);
  expect(issues.at(-1).number).toBe(250);
  // The first call carries per_page=100; the rest follow GitHub's URLs.
  expect(fetchCalls[0]).toBe(
    "https://api.github.com/repos/x/y/issues?per_page=100",
  );
  expect(fetchCalls[1]).toContain("page=2");
});

test("a query-string URL gains per_page with an ampersand, not a question mark", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      fetchCalls.push(url);
      return pageResponse([]);
    }),
  );
  await fetchAllGitHubIssues(
    "https://api.github.com/repos/x/y/issues?labels=blog&state=open",
  );
  expect(fetchCalls[0]).toBe(
    "https://api.github.com/repos/x/y/issues?labels=blog&state=open&per_page=100",
  );
});

test("a non-OK page throws with GitHub's message and status", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      fetchCalls.push(url);
      return new Response(JSON.stringify({ message: "Bad credentials" }), {
        status: 401,
      });
    }),
  );
  await expect(
    fetchAllGitHubIssues("https://api.github.com/repos/x/y/issues"),
  ).rejects.toMatchObject({ status: 401, message: "Bad credentials" });
  expect(fetchCalls).toHaveLength(1);
});

test("a non-array page stops the loop instead of crashing on spread", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => pageResponse({ message: "moved" })),
  );
  const issues = await fetchAllGitHubIssues(
    "https://api.github.com/repos/x/y/issues",
  );
  expect(issues).toEqual([]);
});

test("a self-referential Link header is bounded by the page cap", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      fetchCalls.push(url);
      return pageResponse([{ number: 1 }], `<${url}>; rel="next"`);
    }),
  );
  const issues = await fetchAllGitHubIssues(
    "https://api.github.com/repos/x/y/issues",
  );
  expect(fetchCalls).toHaveLength(10);
  expect(issues).toHaveLength(10);
});
