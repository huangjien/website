import { expect, test, vi } from "vitest";
import { getStaticProps } from "@/pages/index";

const article = {
  id: 5,
  number: 12,
  title: "Public article",
  labels: [{ name: "blog" }, { name: "news" }],
  body: "Article body",
  comments: 2,
};

test("homepage builds a bounded public metadata snapshot without article bodies or comments", async () => {
  vi.stubEnv("GITHUB_REPO", "https://example.test/repos/test/site");
  vi.stubEnv("GITHUB_TOKEN", "test-token");
  const fetch = vi.fn(async () =>
    Response.json([
      article,
      { ...article, id: 6, labels: [{ name: "settings" }] },
      { ...article, id: 7, pull_request: {} },
    ]),
  );
  vi.stubGlobal("fetch", fetch);
  const { props } = await getStaticProps();
  expect(fetch).toHaveBeenCalledTimes(1);
  const url = new URL(fetch.mock.calls[0][0]);
  expect(url.pathname).toBe("/repos/test/site/issues");
  expect(url.searchParams.get("labels")).toBe("blog");
  expect(props.articleIndex).toEqual([
    {
      id: 5,
      number: 12,
      title: "Public article",
      created_at: "",
      updated_at: "",
      "labels.name": ["blog", "news"],
      comments: 2,
    },
  ]);
});

test("homepage can build without credentials or working GitHub", async () => {
  const fetch = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("GITHUB_TOKEN", "");
  expect(await getStaticProps()).toEqual({ props: { articleIndex: null } });
  expect(fetch).not.toHaveBeenCalled();
  vi.stubEnv("GITHUB_REPO", "https://example.test/repos/test/site");
  vi.stubEnv("GITHUB_TOKEN", "test-token");
  expect(await getStaticProps()).toEqual({ props: { articleIndex: null } });
  expect(fetch).toHaveBeenCalledTimes(1);
});
