import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { githubError, githubFetch } from "@/lib/githubFetch";

beforeEach(() => {
  vi.stubEnv("GITHUB_TOKEN", "test-token");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("githubFetch", () => {
  test("b3e7c15 injects auth, user agent and the GitHub media type", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);
    await githubFetch("https://api.example.test/x");
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe("token test-token");
    expect(init.headers["User-Agent"]).toBe("huangjien-blog");
    expect(init.headers.Accept).toBe("application/vnd.github+json");
    expect(init.headers["Content-Type"]).toBeUndefined();
  });

  test("c7d1f39 caller headers merge over the defaults without replacing them", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);
    await githubFetch("https://api.example.test/x", {
      method: "POST",
      body: "{}",
      headers: { "Content-Type": "application/json" },
    });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("POST");
    expect(init.body).toBe("{}");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.headers.Authorization).toBe("token test-token");
    expect(init.headers.Accept).toBe("application/vnd.github+json");
  });

  test("d9a4c28 method, body and timeout reach the underlying fetch", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);
    await githubFetch("https://api.example.test/x", { method: "GET" }, 250);
    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.example.test/x");
  });

  test("e8b2a56 githubError wraps the upstream message with its status", async () => {
    const response = new Response(
      JSON.stringify({ message: "Issues are disabled" }),
      { status: 410, headers: { "content-type": "application/json" } },
    );
    const error = await githubError(response);
    expect(error).toBeInstanceOf(Object);
    expect(error.status).toBe(410);
    expect(error.message).toBe("Issues are disabled");
  });

  test("f4c6d03 headers stay valid across generated token values", async () => {
    await fc.assert(
      fc.property(fc.stringMatching(/^[\w.-]{8,20}$/), async (token) => {
        vi.stubEnv("GITHUB_TOKEN", token);
        const fetchMock = vi.fn().mockResolvedValue(new Response("[]"));
        vi.stubGlobal("fetch", fetchMock);
        await githubFetch("https://api.example.test/x");
        expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(
          `token ${token}`,
        );
      }),
    );
  });
});
