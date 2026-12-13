// @vitest-environment jsdom
import { useEffect, useState } from "react";
import fc from "fast-check";
import { beforeEach, expect, test, vi } from "vitest";
import { mounted } from "./mounted.mjs";
import { Issue } from "@/components/Issue";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key) => key }),
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/issues/12") }));
import { usePathname } from "next/navigation";
import { Breadcrumb } from "@/components/Breadcrumb";
vi.mock("@/lib/fetchWithTimeout", () => ({ fetchWithTimeout: vi.fn() }));
vi.mock("@/components/MarkdownContent", () => ({
  MarkdownContent: ({ children }) => <div data-testid='md'>{children}</div>,
}));
vi.mock("@/components/ArticleComments", () => ({
  ArticleComments: ({ number }) => (
    <div data-testid='comments' data-number={number} />
  ),
}));

// Resolve next/dynamic loaders synchronously after their import promise
// settles, so mounted() sees the real (mocked) module on the first act.
vi.mock("next/dynamic", () => {
  const cache = new Map();
  const resolve = (loader) => {
    if (!cache.has(loader)) {
      let Comp = null;
      loader().then((module) => {
        Comp = module;
      });
      cache.set(loader, () => Comp);
    }
    return cache.get(loader);
  };
  return {
    default: (loader) => {
      const Holder = (props) => {
        const [, force] = useState(0);
        const getComp = resolve(loader);
        useEffect(() => {
          if (!getComp()) loader().then(() => force((n) => n + 1));
          // eslint-disable-next-line react-hooks/exhaustive-deps -- loader is stable per dynamic() call site
        }, []);
        const Comp = getComp();
        return Comp ? <Comp {...props} /> : null;
      };
      return Holder;
    },
  };
});

beforeEach(() => {
  vi.stubEnv("GITHUB_REPO", "https://example.test/repos/test/site");
  vi.stubEnv("GITHUB_TOKEN", "test-token");
});

const githubIssue = (overrides = {}) => ({
  id: 5,
  number: 12,
  title: "Public article",
  created_at: "2026-01-01",
  updated_at: "2026-01-02",
  body: "Article body",
  labels: [{ name: "blog" }],
  comments: 3,
  ...overrides,
});

const issueProps = (overrides = {}) => {
  const i = githubIssue(overrides);
  return {
    id: i.id,
    number: i.number,
    title: i.title,
    created_at: i.created_at,
    updated_at: i.updated_at,
    body: i.body,
    "labels.name": i.labels.map((l) => l.name).filter(Boolean),
    comments: i.comments,
  };
};

test("b7d21e4 the issue page serves only the public issue fields, with its body", async () => {
  const { getServerSideProps } = await import("@/pages/issues/[id]");
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1 }),
      fc.string(),
      fc.string(),
      fc.array(fc.option(fc.string({ maxLength: 12 })), { maxLength: 4 }),
      async (number, title, body, extraLabels) => {
        const labels = ["blog", ...extraLabels.filter(Boolean)];
        fetchWithTimeout
          .mockReset()
          .mockImplementation(async (_url, _o, _t, consume) =>
            consume(
              Response.json(
                githubIssue({
                  number,
                  title,
                  body,
                  labels: labels.map((name) => ({ name })),
                }),
              ),
            ),
          );
        const { props } = await getServerSideProps({
          params: { id: String(number) },
        });
        expect(fetchWithTimeout.mock.calls[0][0]).toBe(
          `https://example.test/repos/test/site/issues/${number}`,
        );
        expect(fetchWithTimeout.mock.calls[0][1].headers.Authorization).toBe(
          "token test-token",
        );
        expect(props).toEqual({
          issue: {
            id: 5,
            number,
            title,
            created_at: "2026-01-01",
            updated_at: "2026-01-02",
            body,
            "labels.name": labels,
            comments: 3,
          },
        });
      },
    ),
  );
});

test("c5e8f02 the issue page 404s drafts, pull requests, bad ids and upstream failures", async () => {
  const { getServerSideProps } = await import("@/pages/issues/[id]");
  const serve = (issue) =>
    fetchWithTimeout
      .mockReset()
      .mockImplementation(async (_url, _o, _t, consume) =>
        consume(Response.json(issue)),
      );
  const notFound = { notFound: true };
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ max: 0 }),
      fc.stringMatching(/^[a-z][a-z0-9]{0,11}$/),
      async (bad, nan) => {
        serve(githubIssue());
        expect(
          await getServerSideProps({ params: { id: String(bad) } }),
        ).toEqual(notFound);
        expect(await getServerSideProps({ params: { id: nan } })).toEqual(
          notFound,
        );
      },
    ),
  );
  serve(githubIssue({ pull_request: {} }));
  expect(await getServerSideProps({ params: { id: "12" } })).toEqual(notFound);
  serve(githubIssue({ labels: [{ name: "notes" }] }));
  expect(await getServerSideProps({ params: { id: "12" } })).toEqual(notFound);
  serve(githubIssue());
  fetchWithTimeout
    .mockReset()
    .mockImplementation(async (_u, _o, _t, consume) =>
      consume(new Response("", { status: 404 })),
    );
  expect(await getServerSideProps({ params: { id: "12" } })).toEqual(notFound);
  fetchWithTimeout.mockReset().mockRejectedValue(new Error("offline"));
  expect(await getServerSideProps({ params: { id: "12" } })).toEqual(notFound);
  vi.stubEnv("GITHUB_REPO", "");
  vi.stubEnv("GITHUB_TOKEN", "");
  fetchWithTimeout.mockReset();
  expect(await getServerSideProps({ params: { id: "12" } })).toEqual(notFound);
  expect(fetchWithTimeout).not.toHaveBeenCalled();
});

test("a1b4d77 the issue page shows title, labels and body on one header row", async () => {
  const { default: IssuePage } = await import("@/pages/issues/[id]");
  await fc.assert(
    fc.asyncProperty(fc.uuid(), async (title) => {
      const issue = issueProps({ title, comments: 2 });
      await mounted(<IssuePage issue={issue} />, (host) => {
        expect(host.querySelector("h1").textContent).toBe(title);
        expect(host.textContent).toContain("blog");
        expect(host.querySelector('[data-testid="md"]').textContent).toBe(
          "Article body",
        );
        expect(
          host
            .querySelector('[data-testid="comments"]')
            .getAttribute("data-number"),
        ).toBe("12");
      });
    }),
  );
  await mounted(<IssuePage issue={issueProps({ comments: 0 })} />, (host) => {
    expect(host.querySelector('[data-testid="comments"]')).toBeNull();
  });
});

test("7f2c9b0 the page drops a leading H1 that repeats the title, keeps other headings", async () => {
  const { default: IssuePage } = await import("@/pages/issues/[id]");
  const duplicated = issueProps({ body: "# Public article\n\nFirst line" });
  await mounted(<IssuePage issue={duplicated} />, (host) => {
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(host.querySelector('[data-testid="md"]').textContent).toBe(
      "First line",
    );
  });
  const different = issueProps({ body: "# Other heading\n\nFirst line" });
  await mounted(<IssuePage issue={different} />, (host) => {
    expect(host.querySelectorAll("h1")).toHaveLength(1);
    expect(host.querySelector('[data-testid="md"]').textContent).toBe(
      "# Other heading\n\nFirst line",
    );
  });
});

test("d4e8a91 the breadcrumb row carries the back-to-list link on issue pages", async () => {
  usePathname.mockReturnValue("/issues/12");
  await mounted(<Breadcrumb />, (host) => {
    const back = host.querySelector('a[title="navigation.back_to_list"]');
    expect(back).not.toBeNull();
    expect(back.getAttribute("href")).toBe("/");
    expect(host.textContent).toContain("12");
  });
  usePathname.mockReturnValue("/");
  await mounted(<Breadcrumb />, (host) => {
    expect(host.textContent).not.toContain("navigation.back_to_list");
  });
});

test("e9c3b58 an opened issue links to its own page; issues without a number do not", async () => {
  await fc.assert(
    fc.asyncProperty(fc.integer({ min: 1 }), async (number) => {
      await mounted(
        <Issue issue={issueProps({ number, comments: 0 })} open />,
        (host) => {
          expect(
            host.querySelector(`a[href="/issues/${number}"]`),
          ).not.toBeNull();
        },
      );
    }),
  );
  await mounted(
    <Issue issue={issueProps({ number: null, comments: 0 })} open />,
    (host) => {
      expect(host.querySelector("a[href^='/issues/']")).toBeNull();
    },
  );
});
