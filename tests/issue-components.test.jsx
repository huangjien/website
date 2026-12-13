// @vitest-environment jsdom
import { act, useEffect, useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import fc from "fast-check";
import { mounted } from "./mounted.mjs";
import { IssueList } from "@/components/IssueList";
import { Issue } from "@/components/Issue";
import { Comment } from "@/components/Comment";
import { ArticleIndex } from "@/components/ArticleIndex";
import { EmptyState } from "@/components/EmptyState";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key) => key }),
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/lib/useSettings", () => ({
  useSettings: () => ({ getSetting: () => undefined }),
}));
vi.mock("@/components/Joke", () => ({
  Joke: () => <div data-testid='joke' />,
}));
vi.mock("@/components/MarkdownContent", () => ({
  MarkdownContent: ({ children }) => <div data-testid='md'>{children}</div>,
}));
vi.mock("@/components/ArticleComments", () => ({
  ArticleComments: ({ number }) => (
    <div data-testid='article-comments' data-number={number} />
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
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(() => {
  vi.useRealTimers();
});

const pageIndicator = (host) =>
  [...host.querySelectorAll("span")].find((s) =>
    /^\d+ \/ \d+$/.test(s.textContent.trim()),
  );

const setNativeValue = (el, value, event) => {
  const proto =
    el.tagName === "TEXTAREA"
      ? HTMLTextAreaElement
      : el.tagName === "SELECT"
        ? HTMLSelectElement
        : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(el, value);
  el.dispatchEvent(new Event(event, { bubbles: true }));
};

const issueDatum = (n, extra = {}) => ({
  id: n,
  number: n,
  title: "issue " + n,
  body: "body " + n,
  created_at: "d1",
  updated_at: "d1",
  ...extra,
});

const listData = (count) =>
  Array.from({ length: count }, (_, i) => issueDatum(i + 1));

const commentDatum = (n, extra = {}) => ({
  id: n,
  body: "comment " + n,
  created_at: "d1",
  updated_at: "d1",
  user: { login: "user" + n, avatar_url: "https://img/" + n + ".png" },
  ...extra,
});

const baseIssue = {
  id: 5,
  number: 5,
  title: "A title",
  body: "**body**",
  created_at: "2026-01-01",
  updated_at: "2026-02-02",
  "labels.name": ["bug", "p1"],
};

test("b3f9c1a pagination buttons and arrow keys move pages and clamp at the edges", async () => {
  await mounted(
    <IssueList ComponentName='Issue' data={listData(12)} />,
    async (host) => {
      const rows = () => host.querySelectorAll('[role="listitem"]');
      expect(rows().length).toBe(5);
      expect(pageIndicator(host).textContent.trim()).toBe("1 / 3");
      expect(host.textContent).toContain("issue.total");
      const next = host.querySelector('button[aria-label="navigation.next"]');
      const prev = host.querySelector(
        'button[aria-label="navigation.previous"]',
      );

      await act(async () =>
        next.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
        ),
      );
      expect(pageIndicator(host).textContent.trim()).toBe("2 / 3");
      expect([...rows()].map((r) => r.querySelector("h2").textContent)).toEqual(
        ["issue 6", "issue 7", "issue 8", "issue 9", "issue 10"],
      );

      await act(async () =>
        next.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
        ),
      );
      expect(pageIndicator(host).textContent.trim()).toBe("3 / 3");
      await act(async () => next.click());
      expect(pageIndicator(host).textContent.trim()).toBe("3 / 3");

      await act(async () =>
        prev.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
        ),
      );
      expect(pageIndicator(host).textContent.trim()).toBe("2 / 3");
      await act(async () => prev.click());
      expect(pageIndicator(host).textContent.trim()).toBe("1 / 3");
      await act(async () =>
        prev.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }),
        ),
      );
      await act(async () => prev.click());
      expect(pageIndicator(host).textContent.trim()).toBe("1 / 3");
      // an unrelated key is ignored by both paging buttons
      await act(async () =>
        next.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Tab", bubbles: true }),
        ),
      );
      await act(async () =>
        prev.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Tab", bubbles: true }),
        ),
      );
      expect(pageIndicator(host).textContent.trim()).toBe("1 / 3");
    },
  );
});

test("a5d7e9b an index button opens its row and scrolls it into view", async () => {
  await mounted(
    <IssueList ComponentName='Issue' data={listData(3)} />,
    async (host) => {
      const row = document.getElementById("article-2");
      row.scrollIntoView = vi.fn();
      const buttons = host.querySelectorAll(
        '[data-testid="article-index"] button',
      );
      expect(buttons.length).toBe(3);
      await act(async () => buttons[1].click());
      expect(row.scrollIntoView).toHaveBeenCalledWith({
        behavior: "smooth",
        block: "start",
      });
      const trigger = row.querySelector("button");
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      await act(async () => trigger.click());
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
    },
  );
});

test("27b8f31 search matches nested and flat label names", async () => {
  const data = [
    issueDatum(1, { labels: [{ name: "ops" }, { name: null }, null] }),
    issueDatum(2, { labels: [{ name: "ui" }] }),
    issueDatum(3, { "labels.name": ["deploy", null] }),
  ];
  await mounted(
    <IssueList ComponentName='Snippets' data={data} />,
    async (host) => {
      const input = host.querySelector('[data-testid="input"]');
      await act(async () => setNativeValue(input, "ops", "input"));
      expect(host.querySelectorAll("pre").length).toBe(1);
      expect(host.querySelector("pre").textContent).toContain("issue 1");
      await act(async () => setNativeValue(input, "deploy", "input"));
      expect(host.querySelectorAll("pre").length).toBe(1);
      expect(host.querySelector("pre").textContent).toContain("issue 3");
      await act(async () => setNativeValue(input, "issue", "input"));
      expect(host.querySelectorAll("pre").length).toBe(3);
    },
  );
});

test("41c7d20 a reduced-motion index click scrolls instantly", async () => {
  window.matchMedia = vi.fn(() => ({ matches: true }));
  try {
    await mounted(
      <IssueList ComponentName='Issue' data={listData(2)} />,
      async (host) => {
        const row = document.getElementById("article-2");
        row.scrollIntoView = vi.fn();
        await act(async () =>
          host
            .querySelectorAll('[data-testid="article-index"] button')[1]
            .click(),
        );
        expect(row.scrollIntoView).toHaveBeenCalledWith({
          behavior: "auto",
          block: "start",
        });
      },
    );
  } finally {
    delete window.matchMedia;
  }
});

test("3e9a5c2 an uncontrolled issue toggles itself and copies an empty body", async () => {
  const writeText = vi.fn().mockResolvedValue();
  Object.defineProperty(window.navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  await mounted(
    <Issue issue={{ ...baseIssue, body: undefined }} />,
    async (host) => {
      const trigger = host.querySelector("button");
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      await act(async () => trigger.click());
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      const copy = host.querySelector('[data-testid="issue-copy"]');
      await act(async () => copy.click());
      expect(writeText).toHaveBeenCalledWith("");
    },
  );
});

test("19d3c47 repeated clicks while a comment is in flight send one request", async () => {
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const fetch = vi
    .fn()
    .mockReturnValueOnce(pending)
    .mockResolvedValue({ ok: true, json: async () => [] });
  vi.stubGlobal("fetch", fetch);
  await mounted(<Comment issue_id={2} list={[]} />, async (host) => {
    const input = host.querySelector("textarea");
    await act(async () => setNativeValue(input, "hi", "input"));
    const send = host.querySelector('button[data-testid="button"]');
    await act(async () => {
      send.click();
      send.click();
      send.click();
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(send.disabled).toBe(true);
    await act(async () => finish({ ok: true }));
    expect(input.value).toBe("");
    expect(host.textContent).toContain("comment.added");
  });
});

test("c8e1f2d the rows-per-page select resizes pages and returns to page one", async () => {
  await mounted(
    <IssueList ComponentName='Issue' data={listData(12)} />,
    async (host) => {
      const rows = () => host.querySelectorAll('[role="listitem"]');
      const next = host.querySelector('button[aria-label="navigation.next"]');
      await act(async () => next.click());
      await act(async () => next.click());
      expect(pageIndicator(host).textContent.trim()).toBe("3 / 3");
      const select = host.querySelector("select");
      await act(async () => setNativeValue(select, "15", "change"));
      expect(pageIndicator(host).textContent.trim()).toBe("1 / 1");
      expect(rows().length).toBe(12);
      await act(async () => setNativeValue(select, "10", "change"));
      expect(pageIndicator(host).textContent.trim()).toBe("1 / 2");
      expect(rows().length).toBe(10);
    },
  );
});

test("d4b8a6e search narrows rows to matching titles and clearing restores all", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.uuid(), { minLength: 3, maxLength: 8 }),
      fc.nat(),
      async (titles, pick) => {
        const query = titles[pick % titles.length].slice(0, 4).toLowerCase();
        const data = titles.map((t, i) => issueDatum(i + 1, { title: t }));
        await mounted(
          <IssueList ComponentName='Snippets' data={data} />,
          async (host) => {
            const input = host.querySelector('[data-testid="input"]');
            await act(async () => setNativeValue(input, query, "input"));
            const expected = titles.filter((t) =>
              t.toLowerCase().includes(query),
            ).length;
            const visible = [...host.querySelectorAll("pre")];
            expect(visible.length).toBe(Math.min(5, expected));
            for (const pre of visible) {
              expect(pre.textContent).toContain(query);
            }
            expect(host.querySelector('[data-testid="joke"]')).toBe(null);
            await act(async () =>
              host.querySelector('button[aria-label="global.clear"]').click(),
            );
            expect(host.querySelectorAll("pre").length).toBe(
              Math.min(5, titles.length),
            );
            expect(host.querySelector('[data-testid="joke"]')).not.toBe(null);
          },
        );
      },
    ),
    { numRuns: 8 },
  );
});

test("e9f3c05 filtering to nothing shows the empty state and shrunk pages reset to one", async () => {
  await mounted(
    <IssueList ComponentName='Issue' data={listData(12)} />,
    async (host) => {
      const next = host.querySelector('button[aria-label="navigation.next"]');
      await act(async () => next.click());
      await act(async () => next.click());
      expect(pageIndicator(host).textContent.trim()).toBe("3 / 3");
      const input = host.querySelector('[data-testid="input"]');
      await act(async () => setNativeValue(input, "zzz-no-match", "input"));
      expect(pageIndicator(host).textContent.trim()).toBe("1 / 1");
      expect(host.textContent).toContain("issue.empty");
      expect(host.querySelectorAll('[role="listitem"]').length).toBe(0);
    },
  );
});

test("f2a6b71 missing or empty data renders the empty state without an index", async () => {
  await mounted(<IssueList ComponentName='Issue' data={[]} />, async (host) => {
    expect(host.textContent).toContain("issue.empty");
    expect(host.querySelector('[data-testid="article-index"]')).toBe(null);
  });
  await mounted(<IssueList ComponentName='Issue' />, async (host) => {
    expect(host.textContent).toContain("issue.empty");
  });
});

test("a1c4e8d the page returns to one when the data prop changes", async () => {
  const data = listData(12);
  await mounted(
    <IssueList ComponentName='Issue' data={data} />,
    async (host, root) => {
      const next = host.querySelector('button[aria-label="navigation.next"]');
      await act(async () => next.click());
      await act(async () => next.click());
      expect(pageIndicator(host).textContent.trim()).toBe("3 / 3");
      await act(async () =>
        root.render(
          <IssueList ComponentName='Issue' data={data.slice(0, 4)} />,
        ),
      );
      expect(pageIndicator(host).textContent.trim()).toBe("1 / 1");
      expect(host.querySelectorAll('[role="listitem"]').length).toBe(4);
    },
  );
});

test("b7e2d94 a non-Issue component name renders raw rows and hides the index", async () => {
  const data = [issueDatum(1)];
  await mounted(
    <IssueList ComponentName='Snippets' data={data} />,
    async (host) => {
      expect(host.querySelector("pre").textContent).toBe(
        JSON.stringify(data[0]),
      );
      expect(host.querySelector('[data-testid="article-index"]')).toBe(null);
    },
  );
});

test("c5d9f07 a missing issue renders nothing", async () => {
  await mounted(<Issue />, async (host) => {
    expect(host.textContent).toBe("");
  });
});

test("d8a2e36 an open issue shows title, labels, updated subtitle and its permalink", async () => {
  await mounted(<Issue issue={baseIssue} open={true} />, async (host) => {
    expect(host.querySelector("h2").textContent).toBe("A title");
    const badges = host.querySelectorAll('span[aria-label="issue.title"]');
    expect([...badges].map((b) => b.textContent)).toEqual(["bug", "p1"]);
    const subtitle = host
      .querySelector("h2 + span")
      .textContent.replace(/\s+/g, " ")
      .trim();
    expect(subtitle).toBe(
      "issue.last_update: 2026-02-02 issue.created: 2026-01-01",
    );
    expect(host.querySelector("a").getAttribute("href")).toBe("/issues/5");
    expect(host.querySelector('[data-testid="md"]').textContent).toContain(
      "body",
    );
    expect(host.querySelector('[data-testid="article-comments"]')).toBe(null);
  });
});

test("e3b7c49 a never-edited issue omits the last-update prefix", async () => {
  await fc.assert(
    fc.asyncProperty(fc.string({ minLength: 1, maxLength: 8 }), async (day) => {
      await mounted(
        <Issue
          issue={{
            ...baseIssue,
            created_at: day,
            updated_at: day,
            "labels.name": [],
          }}
          open={true}
        />,
        async (host) => {
          const subtitle = host.querySelector("h2 + span").textContent;
          expect(subtitle).not.toContain("issue.last_update");
          expect(subtitle).toContain("issue.created");
          expect(
            host.querySelectorAll('span[aria-label="issue.title"]').length,
          ).toBe(0);
        },
      );
    }),
    { numRuns: 5 },
  );
});

test("f6c1a58 a loading body offers retry only when a retry handler exists", async () => {
  const onRetryBody = vi.fn();
  await mounted(
    <Issue
      issue={baseIssue}
      open={true}
      loadingBody={true}
      onRetryBody={onRetryBody}
    />,
    async (host) => {
      const retry = [...host.querySelectorAll("button")].find(
        (b) => b.textContent === "admin.retry",
      );
      expect(retry).toBeTruthy();
      expect(host.querySelector('[data-testid="md"]')).toBe(null);
      await act(async () => retry.click());
      expect(onRetryBody).toHaveBeenCalledTimes(1);
    },
  );
  await mounted(
    <Issue issue={baseIssue} open={true} loadingBody={true} />,
    async (host) => {
      expect(host.textContent).toContain("global.loading");
    },
  );
});

test("a9e4d12 copy writes the body, flips to copied and reverts after two seconds", async () => {
  const writeText = vi.fn().mockResolvedValue();
  Object.defineProperty(window.navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  vi.useFakeTimers();
  try {
    await mounted(<Issue issue={baseIssue} open={true} />, async (host) => {
      const copy = host.querySelector('[data-testid="issue-copy"]');
      await act(async () => copy.click());
      expect(writeText).toHaveBeenCalledWith("**body**");
      expect(copy.getAttribute("title")).toBe("copy_button.copied");
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(copy.getAttribute("title")).toBe("copy_button.copied");
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(copy.getAttribute("title")).toBe(null);
      // copy again and unmount with the revert timer pending
      await act(async () => copy.click());
      expect(copy.getAttribute("title")).toBe("copy_button.copied");
    });
  } finally {
    vi.useRealTimers();
  }
});

test("b2d8f60 a failing or missing clipboard keeps the previous copy state", async () => {
  const writeText = vi.fn().mockRejectedValue(new Error("denied"));
  Object.defineProperty(window.navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  await mounted(<Issue issue={baseIssue} open={true} />, async (host) => {
    const copy = host.querySelector('[data-testid="issue-copy"]');
    await act(async () => copy.click());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(copy.getAttribute("title")).toBe(null);
  });
  Object.defineProperty(window.navigator, "clipboard", {
    value: undefined,
    configurable: true,
  });
  await mounted(<Issue issue={baseIssue} open={true} />, async (host) => {
    const copy = host.querySelector('[data-testid="issue-copy"]');
    await act(async () => copy.click());
    expect(copy.getAttribute("title")).toBe(null);
  });
});

test("c7f3b81 comments render inside an open issue only when present", async () => {
  await mounted(
    <Issue issue={baseIssue} open={true} commentsData={[]} />,
    async (host) => {
      expect(host.querySelector('[data-testid="article-comments"]')).toBe(null);
    },
  );
  await mounted(
    <Issue issue={{ ...baseIssue, commentsData: [{ id: 1 }] }} open={true} />,
    async (host) => {
      await act(async () => {});
      expect(
        host
          .querySelector('[data-testid="article-comments"]')
          .getAttribute("data-number"),
      ).toBe("5");
    },
  );
  await mounted(
    <Issue issue={{ ...baseIssue, comments: 3 }} open={true} />,
    async (host) => {
      await act(async () => {});
      expect(host.querySelector('[data-testid="article-comments"]')).not.toBe(
        null,
      );
    },
  );
});

test("d1e6c92 provided comments render flattened without any fetch", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await mounted(
    <Comment
      issue_id={4}
      list={[
        commentDatum(1),
        commentDatum(2, { updated_at: "d2" }),
        { ...commentDatum(3), user: undefined },
      ]}
    />,
    async (host) => {
      expect(fetch).not.toHaveBeenCalled();
      expect([...host.querySelectorAll("i")].map((i) => i.textContent)).toEqual(
        ["user1", "user2", ""],
      );
      expect(host.textContent).toContain("?");
      expect(host.textContent).toContain("comment 1");
      const subtitles = [
        ...host.querySelectorAll('[data-testid="accordion-trigger"] span'),
      ]
        .filter((s) => s.textContent.includes("issue."))
        .map((s) => s.textContent.replace(/\s+/g, " ").trim());
      expect(subtitles[0]).toBe("issue.created: d1");
      expect(subtitles[1]).toBe("issue.last_update: d2 issue.created: d1");
    },
  );
});

test("e5b0d43 comments are fetched for the issue when no list is given", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => [commentDatum(7)] });
  vi.stubGlobal("fetch", fetch);
  await mounted(<Comment issue_id={9} />, async (host) => {
    expect(fetch).toHaveBeenCalledWith("/api/comments?issue_number=9", {
      method: "GET",
    });
    expect(host.textContent).toContain("user7");
  });
});

test("f8a3d54 unusable payloads and missing issues degrade quietly", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => null }));
  await mounted(<Comment issue_id={1} />, async (host) => {
    expect(host.textContent).toBe("");
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ json: async () => ({ surprise: true }) }),
  );
  await mounted(<Comment issue_id={1} />, async (host) => {
    expect(host.textContent).toContain("comment.add");
    expect(host.querySelector('[data-testid="accordion-item"]')).toBe(null);
  });
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await mounted(<Comment />, async (host) => {
    expect(fetch).not.toHaveBeenCalled();
    expect(host.textContent).toContain("comment.add");
  });
});

test("a2c7e61 a failed comment fetch keeps the form", async () => {
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("boom")));
  await mounted(<Comment issue_id={2} />, async (host) => {
    expect(err).toHaveBeenCalled();
    expect(host.textContent).toContain("comment.add");
  });
});

test("b4e9a73 a comment posts, refreshes, then its success note clears after three seconds", async () => {
  vi.useFakeTimers();
  const onRefresh = vi.fn();
  const newOne = commentDatum(11);
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: true })
    .mockResolvedValueOnce({ ok: true, json: async () => [newOne] })
    .mockResolvedValueOnce({ ok: true })
    .mockResolvedValue({
      ok: true,
      json: async () => [newOne, commentDatum(12)],
    });
  vi.stubGlobal("fetch", fetch);
  await mounted(
    <Comment issue_id={6} list={[]} onRefresh={onRefresh} />,
    async (host) => {
      const input = host.querySelector("textarea");
      const send = host.querySelector('button[data-testid="button"]');
      await act(async () => setNativeValue(input, "hello", "input"));
      await act(async () => send.click());
      expect(fetch.mock.calls[0]).toEqual([
        "/api/comments?issue_number=6",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: "hello" }),
        },
      ]);
      expect(input.value).toBe("");
      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain("comment.added");
      expect(host.querySelector('[data-testid="md"]').textContent).toContain(
        "comment 11",
      );

      await act(async () => setNativeValue(input, "again", "input"));
      await act(async () => send.click());
      expect(fetch.mock.calls[2][1].body).toBe(
        JSON.stringify({ body: "again" }),
      );
      expect(onRefresh).toHaveBeenCalledTimes(2);
      expect(host.textContent).toContain("comment.added");

      await act(async () => {
        vi.advanceTimersByTime(3000);
      });
      expect(host.textContent).not.toContain("comment.added");
    },
  );
});

test("08f4b12 unmounting with a pending success note clears its timer", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
  vi.stubGlobal("fetch", fetch);
  const clearTimeoutSpy = vi.spyOn(global, "clearTimeout");
  await mounted(<Comment issue_id={8} list={[]} />, async (host) => {
    const input = host.querySelector("textarea");
    await act(async () => setNativeValue(input, "bye", "input"));
    await act(async () =>
      host.querySelector('button[data-testid="button"]').click(),
    );
    expect(host.textContent).toContain("comment.added");
  });
  expect(clearTimeoutSpy).toHaveBeenCalled();
});

test("c0d5f94 a rejected comment surfaces the mapped error and keeps the draft", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: "  too long  " }),
    }),
  );
  const onRefresh = vi.fn();
  await mounted(
    <Comment issue_id={3} list={[]} onRefresh={onRefresh} />,
    async (host) => {
      const input = host.querySelector("textarea");
      await act(async () => setNativeValue(input, "hi", "input"));
      await act(async () =>
        host.querySelector('button[data-testid="button"]').click(),
      );
      expect(host.textContent).toContain("too long");
      expect(host.querySelector("textarea").value).toBe("hi");
      expect(onRefresh).not.toHaveBeenCalled();
    },
  );
});

test("d3f1b05 a network failure shows the generic comment error", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")));
  await mounted(<Comment issue_id={3} list={[]} />, async (host) => {
    const input = host.querySelector("textarea");
    await act(async () => setNativeValue(input, "hi", "input"));
    await act(async () =>
      host.querySelector('button[data-testid="button"]').click(),
    );
    expect(host.textContent).toContain("comment.create_error");
    expect(host.querySelector("textarea").value).toBe("hi");
  });
});

test("e7a2c36 an empty or blank comment never posts", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await mounted(<Comment issue_id={5} list={[]} />, async (host) => {
    const send = host.querySelector('button[data-testid="button"]');
    expect(send.disabled).toBe(true);
    const input = host.querySelector("textarea");
    await act(async () => setNativeValue(input, "   ", "input"));
    expect(send.disabled).toBe(true);
    await act(async () => send.click());
    expect(fetch).not.toHaveBeenCalled();
  });
});

test("f9b4d17 the article index lists titles, marks the open entry and reports selection", async () => {
  await mounted(<ArticleIndex items={[]} />, async (host) => {
    expect(host.textContent).toBe("");
  });
  const onSelect = vi.fn();
  const items = [
    { id: 1, title: "first" },
    { id: "x", title: "second" },
  ];
  await mounted(
    <ArticleIndex items={items} openId={1} onSelect={onSelect} />,
    async (host) => {
      const nav = host.querySelector('[data-testid="article-index"]');
      const buttons = nav.querySelectorAll("button");
      expect(buttons.length).toBe(2);
      expect(nav.textContent).toContain("index.title");
      expect(buttons[0].getAttribute("aria-expanded")).toBe("true");
      expect(buttons[0].getAttribute("aria-current")).toBe("true");
      expect(buttons[1].getAttribute("aria-expanded")).toBe("false");
      await act(async () => buttons[1].click());
      expect(onSelect).toHaveBeenCalledWith("x");
    },
  );
});

test("a6c0e85 the empty state renders its message with a box or custom icon", async () => {
  await mounted(<EmptyState message='no issues here' />, async (host) => {
    expect(host.querySelector("svg")).not.toBe(null);
    expect(host.textContent).toContain("no issues here");
  });
  const Custom = (props) => <i data-testid='custom-icon' {...props} />;
  await mounted(<EmptyState message='custom' icon={Custom} />, async (host) => {
    expect(host.querySelector('[data-testid="custom-icon"]')).not.toBe(null);
    expect(host.textContent).toContain("custom");
  });
});
