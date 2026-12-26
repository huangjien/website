import dns from "node:dns";
import * as fc from "fast-check";
import { getServerSession } from "next-auth/next";
import { beforeEach, expect, test, vi } from "vitest";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import author from "@/pages/api/author";
import comments from "@/pages/api/comments";
import proxy from "@/pages/api/image-proxy";
import issues from "@/pages/api/issues";

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
vi.mock("@/lib/fetchWithTimeout", () => ({
  fetchWithTimeout: vi.fn(),
  parseErrorResponse: vi.fn(async (response) => {
    try {
      const data = await response.json();
      return data?.message || data?.error || "";
    } catch {
      return "";
    }
  }),
}));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: () => ({ allowed: true }),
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

test("15a4d8b author permissions follow every sign-in and sign-out without caching", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.option(fc.emailAddress()), { minLength: 1, maxLength: 6 }),
      async (emails) => {
        for (const email of [...emails, null]) {
          getServerSession.mockResolvedValueOnce(
            email ? { user: { email } } : null,
          );
          const res = await request(author);
          expect(res.headers["Cache-Control"]).toBe("no-store");
          expect(res.body).toEqual({
            authenticated: !!email,
            canPublish: !!email,
          });
        }
      },
    ),
  );
});

test("5c12ebb 4d27371 GitHub writes identify the client and normalize labels and comment text", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.nat(),
      fc.array(
        fc.constantFrom(" Blog ", "blog", "tag", " tag ", "news", "文章"),
        { maxLength: 10 },
      ),
      async (n, labels) => {
        fetchWithTimeout
          .mockReset()
          .mockImplementation(async () => Response.json({ number: n + 1 }));
        const text = "post " + n;
        const issue = await request(issues, {}, { title: " " + text, labels });
        expect(issue.statusCode).toBe(200);
        const comment = await request(
          comments,
          { issue_number: String(n + 1) },
          { body: text + "\n" },
        );
        expect(comment.statusCode).toBe(201);
        const calls = fetchWithTimeout.mock.calls;
        expect(calls).toHaveLength(2);
        for (const [, options] of calls)
          expect(options.headers["User-Agent"]).toMatch(/\S/);
        expect(JSON.parse(calls[0][1].body)).toEqual({
          title: text,
          labels: [
            ...new Set([
              "blog",
              ...labels.map((l) => l.trim()).filter((l) => l !== "Blog"),
            ]),
          ],
        });
        expect(JSON.parse(calls[1][1].body)).toEqual({ body: text });
      },
    ),
  );
});

test("4d27371 invalid or anonymous mutations never reach GitHub", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.boolean(),
      fc.boolean(),
      fc.stringMatching(/^[ \t]{0,15}$/),
      async (isIssue, authenticated, blank) => {
        fetchWithTimeout.mockReset();
        getServerSession.mockResolvedValueOnce(
          authenticated ? { user: {} } : null,
        );
        const res = await request(
          isIssue ? issues : comments,
          { issue_number: "1" },
          { title: blank, body: blank },
        );
        expect(res.statusCode).toBe(authenticated ? 400 : 401);
        expect(fetchWithTimeout).not.toHaveBeenCalled();
      },
    ),
  );
});

test("5ca93bf malformed URLs get a client error before fetching", async () => {
  await fc.assert(
    fc.asyncProperty(fc.string(), fc.boolean(), async (text, encoded) => {
      fetchWithTimeout.mockReset();
      const res = await request(proxy, {
        url: "invalid " + text + (encoded ? "%" : ""),
      });
      expect(res.statusCode).toBe(400);
      expect(fetchWithTimeout).not.toHaveBeenCalled();
    }),
  );
});

test("5b2b48d attachment redirects deliver the image without forwarding GitHub credentials", async () => {
  const hosts = fc.constantFrom(
    "private-user-images.githubusercontent.com",
    "github-production-user-asset-6210df.s3.amazonaws.com",
  );
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(),
      hosts,
      fc.uint8Array({ minLength: 1 }),
      async (id, host, bytes) => {
        const url = "https://github.com/user-attachments/assets/" + id;
        const target = "https://" + host + "/" + id;
        fetchWithTimeout
          .mockReset()
          .mockResolvedValueOnce(Response.redirect(target))
          .mockResolvedValueOnce(
            new Response(bytes, { headers: { "Content-Type": "image/png" } }),
          );
        const res = await request(proxy, { url });
        expect(res.statusCode).toBe(200);
        expect(res.body).toEqual(Buffer.from(bytes));
        const [first, second] = fetchWithTimeout.mock.calls;
        expect(first[1].headers.Authorization).toBe("token test-token");
        expect(second[0]).toBe(target);
        expect(second[1].headers.Authorization).toBeUndefined();
      },
    ),
  );
});

test("686ad8e 5c12ebb fetching inline comments preserves issue order and bounds GitHub requests", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.boolean(), { minLength: 1, maxLength: 30 }),
      fc.boolean(),
      async (flags, include) => {
        const data = flags.map((hasComments, i) => ({
          number: i + 1,
          comments: Number(hasComments),
        }));
        fetchWithTimeout
          .mockReset()
          .mockResolvedValueOnce(Response.json(data))
          .mockImplementation(async (url) =>
            Response.json([{ issue: Number(url.split("/").at(-2)) }]),
          );
        const res = await request(issues, {
          includeComments: include ? "1" : "0",
        });
        const expected = data.map((issue, i) =>
          include && flags[i] && flags.slice(0, i).filter(Boolean).length < 10
            ? { ...issue, __comments: [{ issue: i + 1 }] }
            : issue,
        );
        expect(res.body).toEqual(expected);
        expect(fetchWithTimeout.mock.calls).toHaveLength(
          1 + expected.filter((i) => i.__comments).length,
        );
        for (const [, options] of fetchWithTimeout.mock.calls)
          expect(options.headers["User-Agent"]).toMatch(/\S/);
      },
    ),
  );
});

test("bb7a0e5 authenticated comment reads preserve the issue number and response", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1 }),
      fc.array(fc.record({ body: fc.string(), id: fc.nat() })),
      async (number, rows) => {
        fetchWithTimeout.mockReset().mockResolvedValueOnce(Response.json(rows));
        const res = await request(comments, { issue_number: String(number) });
        expect(res.statusCode).toBe(200);
        expect(res.body).toEqual(rows);
        expect(fetchWithTimeout.mock.calls[0][0]).toBe(
          `https://example.test/repos/test/site/issues/${number}/comments`,
        );
        expect(
          fetchWithTimeout.mock.calls[0][1].headers["User-Agent"],
        ).toBeTruthy();
      },
    ),
  );
});

test("bb7a0e5 upstream failures without a status produce a structured 500", async () => {
  await fc.assert(
    fc.asyncProperty(fc.boolean(), fc.string(), async (isIssue, message) => {
      fetchWithTimeout.mockReset().mockRejectedValueOnce(new Error(message));
      const res = await request(isIssue ? issues : comments, {
        issue_number: "1",
      });
      expect(res.statusCode).toBe(500);
      expect(res.body.error).toBe(message || "Internal Server Error");
    }),
  );
});

test("77f8a1b joke responses retain metadata and normalize two-part, single and empty jokes", async () => {
  const { default: joke } = await import("@/pages/api/joke");
  const part = fc.option(fc.string());
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        setup: part,
        delivery: part,
        joke: part,
        id: fc.nat(),
        category: fc.uuid(),
        type: fc.constantFrom("single", "twopart"),
      }),
      async (data) => {
        fetchWithTimeout
          .mockReset()
          .mockImplementation(() => Response.json(data));
        const { setup, delivery, joke: single, ...metadata } = data;
        const res = await request(joke);
        expect(res.body).toEqual({
          ...metadata,
          joke:
            setup && delivery
              ? [setup, delivery].join(" ")
              : single || "No joke available",
        });
      },
    ),
  );
});

test("377789a forwarded client IPs are selected before intermediate proxies", async () => {
  const { getClientIp } = await import("@/lib/apiRoute");
  fc.assert(
    fc.property(
      fc.ipV4(),
      fc.array(fc.ipV4()),
      fc.option(fc.ipV4()),
      (client, hops, edge) => {
        expect(
          getClientIp({
            headers: {
              "x-forwarded-for": [client, ...hops].join(", "),
              "cf-connecting-ip": edge,
            },
          }),
        ).toBe(edge ?? client);
      },
    ),
  );
});

test("665d91d the about API and prerender read the same repository README", async () => {
  const { default: about } = await import("@/pages/api/about");
  const { getStaticProps } = await import("@/pages/about");
  await fc.assert(
    fc.asyncProperty(fc.string(), async (text) => {
      fetchWithTimeout
        .mockReset()
        .mockImplementation(async (_url, _options, _timeout, consume) =>
          consume(new Response(text)),
        );
      expect(await getStaticProps()).toEqual({ props: { about: text } });
      expect((await request(about)).body).toBe(text);
      expect(fetchWithTimeout.mock.calls.map(([url]) => url)).toEqual(
        Array(2).fill(
          "https://raw.githubusercontent.com/huangjien/website/main/README.md",
        ),
      );
    }),
  );
});

test("F6 every first-ten comment mask fetches up to ten eligible issues in order", async () => {
  for (let mask = 0; mask < 1024; mask++) {
    const data = Array.from({ length: 11 }, (_, i) => ({
      number: i + 1,
      comments: Number(i === 10 || Boolean(mask & (1 << i))),
    }));
    fetchWithTimeout
      .mockReset()
      .mockResolvedValueOnce(Response.json(data))
      .mockImplementation(async (url) =>
        Response.json([Number(url.split("/").at(-2))]),
      );
    const res = await request(issues, { includeComments: "1" });
    const eligible = data.filter((item) => item.comments).slice(0, 10);
    const expected = data.map((item) =>
      eligible.includes(item) ? { ...item, __comments: [item.number] } : item,
    );
    expect(res.body).toEqual(expected);
    expect(fetchWithTimeout.mock.calls.length).toBe(
      1 + expected.filter((row) => row.__comments).length,
    );
  }
});
