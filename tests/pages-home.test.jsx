// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key) => key }),
}));
vi.mock("ahooks", () => ({ useTitle: vi.fn() }));
vi.mock("@/lib/useGithubContent", () => ({
  useGithubContent: vi.fn(),
}));
vi.mock("@/components/IssueList", () => ({
  IssueList: (props) => (
    <div
      data-testid='issue-list'
      data-tags={JSON.stringify(props.tags)}
      data-loading={String(props.loadingBodies)}
      data-body-error={props.bodyError ? "refresh" : "none"}
    />
  ),
}));
vi.mock("@/components/MarkdownContent", () => ({
  MarkdownContent: ({ children }) => (
    <div data-testid='markdown'>{children}</div>
  ),
}));
vi.mock("@/lib/readme", () => ({ fetchReadme: vi.fn() }));
vi.mock("@/lib/githubIssues", () => ({
  fetchPublicArticleIndex: vi.fn(),
}));

import { useGithubContent } from "@/lib/useGithubContent";
import { useTitle } from "ahooks";
import { fetchReadme } from "@/lib/readme";
import { fetchPublicArticleIndex } from "@/lib/githubIssues";
import Home, { getStaticProps as homeStaticProps } from "@/pages/index";
import About, { getStaticProps as aboutStaticProps } from "@/pages/about";
import aboutApi from "@/pages/api/about";

beforeEach(() => {
  vi.clearAllMocks();
  for (const level of ["info", "warn", "error"])
    vi.spyOn(console, level).mockImplementation(() => {});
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

describe("pages: home and about", () => {
  test("a1f2c3d home renders the issue list from hook data and marks comment deferral", () => {
    const articleIndex = [{ number: 7, title: "post" }];
    const issues = [{ number: 7 }];
    useGithubContent.mockReturnValue({
      tags: ["web"],
      issues,
      error: null,
      refresh: () => {},
    });
    const html = renderToStaticMarkup(<Home articleIndex={articleIndex} />);
    expect(html).toContain("hallmark-page");
    expect(html).toContain("hallmark-section");
    expect(html).toContain('data-tags="[&quot;web&quot;]"');
    expect(html).toContain('data-loading="false"');
    expect(html).toContain('data-body-error="none"');
    expect(useTitle).toHaveBeenCalledWith("header.home");
    expect(useGithubContent).toHaveBeenCalledWith({
      withReadme: false,
      articleIndex,
      deferComments: true,
    });
  });

  test("b4e8f91 home flags body refresh when issues fall back to the article index with an error", () => {
    const articleIndex = [{ number: 1 }];
    useGithubContent.mockReturnValue({
      tags: [],
      issues: articleIndex,
      error: new Error("comments failed"),
      refresh: () => {},
    });
    const html = renderToStaticMarkup(<Home articleIndex={articleIndex} />);
    expect(html).toContain('data-loading="true"');
    expect(html).toContain('data-body-error="refresh"');
  });

  test("c9d04e2 home defaults to a null article index when props are absent", () => {
    useGithubContent.mockReturnValue({
      tags: [],
      issues: null,
      error: null,
      refresh: () => {},
    });
    const html = renderToStaticMarkup(<Home />);
    expect(useGithubContent).toHaveBeenCalledWith(
      expect.objectContaining({ articleIndex: null, deferComments: true }),
    );
    expect(html).toContain('data-tags="[]"');
  });

  test("d7a35bb home getStaticProps returns the fetched index and falls back to null on failure", async () => {
    const index = [{ number: 3 }];
    fetchPublicArticleIndex.mockResolvedValueOnce(index);
    await expect(homeStaticProps()).resolves.toEqual({
      props: { articleIndex: index },
    });
    fetchPublicArticleIndex.mockRejectedValueOnce(new Error("rate limited"));
    await expect(homeStaticProps()).resolves.toEqual({
      props: { articleIndex: null },
    });
  });

  test("e2c6b8a about prefers prerendered prose and skips the client readme fetch", () => {
    useGithubContent.mockReturnValue({ about: "client prose" });
    const html = renderToStaticMarkup(<About about='# prerendered' />);
    expect(html).toContain("hallmark-prose");
    expect(html).toContain("# prerendered");
    expect(useGithubContent).toHaveBeenCalledWith({
      withIssues: false,
      withReadme: false,
    });
    expect(useTitle).toHaveBeenCalledWith("header.about");
  });

  test("f05d9c3 about renders client-fetched prose when nothing was prerendered", () => {
    useGithubContent.mockReturnValue({ about: "fetched prose" });
    const html = renderToStaticMarkup(<About />);
    expect(html).toContain("fetched prose");
    expect(useGithubContent).toHaveBeenCalledWith({
      withIssues: false,
      withReadme: true,
    });
  });

  test("a88b1e7 about getStaticProps handles ok, non-ok and thrown readme fetches", async () => {
    fetchReadme.mockResolvedValueOnce({ ok: true, body: "# readme" });
    await expect(aboutStaticProps()).resolves.toEqual({
      props: { about: "# readme" },
    });
    fetchReadme.mockResolvedValueOnce({ ok: false, body: "# ignored" });
    await expect(aboutStaticProps()).resolves.toEqual({
      props: { about: null },
    });
    fetchReadme.mockRejectedValueOnce(new Error("dns"));
    await expect(aboutStaticProps()).resolves.toEqual({
      props: { about: null },
    });
  });

  test("b31f7d5 about api returns cached readme body on success", async () => {
    fetchReadme.mockResolvedValueOnce({ ok: true, status: 200, body: "# hi" });
    const res = await request(aboutApi);
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe("# hi");
    expect(res.headers["Cache-Control"]).toBe(
      "public, s-maxage=300, stale-while-revalidate=3600",
    );
  });

  test("c55a920 about api mirrors the upstream status when readme fetch fails", async () => {
    fetchReadme.mockResolvedValueOnce({ ok: false, status: 422, body: "" });
    const res = await request(aboutApi);
    expect(res.statusCode).toBe(422);
    expect(res.body).toEqual({
      error: "Failed to load about content",
      details: null,
    });
    expect(res.headers["Cache-Control"]).toBeUndefined();
  });

  test("d94e6b1 about api maps an aborted upstream request to a 504 timeout", async () => {
    fetchReadme.mockRejectedValueOnce(
      Object.assign(new Error("aborted"), { name: "AbortError" }),
    );
    const res = await request(aboutApi);
    expect(res.statusCode).toBe(504);
    expect(JSON.parse(JSON.stringify(res.body)).error).toContain("timed out");
  });

  test("e68c3fa about api passes unexpected upstream errors through as structured failures", async () => {
    fetchReadme.mockRejectedValueOnce(new TypeError("network down"));
    const res = await request(aboutApi);
    expect(res.statusCode).toBe(500);
    expect(res.body?.error ?? JSON.stringify(res.body)).toBeDefined();
    expect(res.headers["Cache-Control"]).toBeUndefined();
  });
});
