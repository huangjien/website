// @vitest-environment jsdom
import { describe, expect, test, vi, afterEach } from "vitest";
import fc from "fast-check";
import {
  getValueByPath,
  hashCode,
  setMessage,
  getReadme,
  getRawContent,
  getIssues,
  getJoke,
  properties2Json,
} from "@/lib/Requests.js";
import {
  fetchWithTimeout,
  parseErrorResponse,
} from "@/lib/fetchWithTimeout.js";
import { formatFileSize, formatUnixTime } from "@/lib/format.js";
import { parseYouTubeVideoId } from "@/lib/youtube.js";

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("getValueByPath", () => {
  test("a1f3c2 returns undefined for null or undefined path", () => {
    expect(getValueByPath({ a: 1 }, null)).toBeUndefined();
    expect(getValueByPath({ a: 1 }, undefined)).toBeUndefined();
  });

  test("b2e4d5 returns whole data for empty path", () => {
    const data = { a: [1, 2] };
    expect(getValueByPath(data, "")).toBe(data);
  });

  test("c3d5e6 resolves dotted path with optional chaining on missing keys", () => {
    const data = { user: { name: "kim", tags: ["x"] } };
    expect(getValueByPath(data, "user.name")).toBe("kim");
    expect(getValueByPath(data, "user.tags.0")).toBe("x");
    expect(getValueByPath(data, "user.missing.deep")).toBeUndefined();
    expect(getValueByPath(null, "a.b")).toBeUndefined();
  });

  test("d4f6a7 property: numeric array indexes resolve like object keys", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer()),
        fc.nat(),
        (arr, i) => getValueByPath(arr, String(i)) === arr[i],
      ),
    );
  });
});

describe("hashCode", () => {
  test("e5a7b8 returns 0 for falsy input", () => {
    expect(hashCode("")).toBe(0);
    expect(hashCode(null)).toBe(0);
    expect(hashCode(undefined)).toBe(0);
  });

  test("f6b8c9 matches the java-style 32-bit hash formula", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        let expected = 0;
        for (let i = 0; i < s.length; i++) {
          expected = (expected << 5) - expected + s.charCodeAt(i);
          expected = expected & expected;
        }
        expect(hashCode(s)).toBe(expected);
      }),
    );
  });

  test("a7c9d0 known value stability", () => {
    expect(hashCode("hello")).toBe(99162322);
  });
});

describe("setMessage", () => {
  test("b8d0e1 stores JSON envelope in sessionStorage", () => {
    setMessage("success", "saved");
    expect(sessionStorage.getItem("message")).toBe(
      JSON.stringify({ messageType: "success", message: "saved" }),
    );
    setMessage("error", "boom");
    expect(JSON.parse(sessionStorage.getItem("message"))).toEqual({
      messageType: "error",
      message: "boom",
    });
  });
});

describe("api helpers", () => {
  test("c9e1f2 getReadme fetches /api/about and returns text", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("readme body"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getReadme()).resolves.toBe("readme body");
    expect(fetchMock).toHaveBeenCalledWith("/api/about", { method: "GET" });
  });

  test("d0f2a3 getRawContent fetches given url and returns text", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("raw content"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getRawContent("https://example.com/x.md")).resolves.toBe(
      "raw content",
    );
    expect(fetchMock).toHaveBeenCalledWith("https://example.com/x.md", {
      method: "GET",
    });
  });

  test("e1a3b4 getIssues defaults to plain endpoint, opt-in adds includeComments", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response("[]")));
    vi.stubGlobal("fetch", fetchMock);
    await getIssues();
    await getIssues(true);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/issues", {
      method: "GET",
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/issues?includeComments=1",
      { method: "GET" },
    );
  });

  test("f2b4c5 getJoke hits jokeapi and returns parsed json", async () => {
    const payload = { setup: "why", delivery: "because" };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(getJoke()).resolves.toEqual(payload);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "v2.jokeapi.dev/joke/Programming",
    );
    expect(fetchMock.mock.calls[0][0]).toContain("type=twopart");
  });
});

describe("properties2Json", () => {
  test("a3c5d6 returns empty array for falsy input", () => {
    expect(properties2Json("")).toEqual([]);
    expect(properties2Json(null)).toEqual([]);
    expect(properties2Json(undefined)).toEqual([]);
  });

  test("b4d6e7 splits key=value lines, trims, keeps line index as key", () => {
    expect(
      properties2Json("  db.host = localhost \n# comment\n\npassword=secret"),
    ).toEqual([
      { key: 0, name: "db.host", value: "localhost" },
      { key: 1, name: "# comment", value: "" },
      { key: 3, name: "password", value: "secret" },
    ]);
  });

  test("c5e7f8 value may contain equals signs; only first splits", () => {
    expect(properties2Json("url=https://a.b?x=1")).toEqual([
      { key: 0, name: "url", value: "https://a.b?x=1" },
    ]);
  });

  test("d6f8a9 line without '=' becomes name-only entry with empty value", () => {
    expect(properties2Json("justAName")).toEqual([
      { key: 0, name: "justAName", value: "" },
    ]);
  });
});

describe("fetchWithTimeout (real implementation, stubbed fetch)", () => {
  test("e7f9b0 resolves response when fetch settles before deadline", async () => {
    const response = new Response("ok");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementation(
          () =>
            new Promise((resolve) => setTimeout(() => resolve(response), 30)),
        ),
    );
    await expect(fetchWithTimeout("/x", {}, 5000)).resolves.toBe(response);
  });

  test("f8a0c1 rejects AbortError when fetch is still pending at deadline", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(
        (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener("abort", () =>
              reject(
                new Error("The operation was aborted", {
                  cause: signal.reason,
                }),
              ),
            );
          }),
      ),
    );
    await expect(fetchWithTimeout("/x", {}, 10)).rejects.toThrow(/aborted/i);
  });

  test("a9b1d2 consume callback runs inside deadline and its result is returned", async () => {
    const response = new Response(JSON.stringify({ v: 7 }), {
      headers: { "content-type": "application/json" },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    const consume = vi.fn(async (res) => res.json());
    await expect(fetchWithTimeout("/x", {}, 1000, consume)).resolves.toEqual({
      v: 7,
    });
    expect(consume).toHaveBeenCalledWith(response);
  });

  test("b0c2e3 consume rejection clears the timer and propagates", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope")));
    await expect(
      fetchWithTimeout("/x", {}, 1000, () =>
        Promise.reject(new Error("bad body")),
      ),
    ).rejects.toThrow("bad body");
    // if the timer had not been cleared, this test would leak a pending abort
  });

  test("c1d3f4 passes caller options through and merges external signal", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("ok")));
    const external = new AbortController();
    await fetchWithTimeout(
      "/x",
      { method: "POST", headers: { a: "b" }, signal: external.signal },
      1000,
    );
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/x");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ a: "b" });
    expect(init.signal.aborted).toBe(false);
    // aborting the external signal must abort the merged signal
    external.abort();
    expect(init.signal.aborted).toBe(true);
  });

  test("d2e4a5 external abort before fetch resolves rejects even with long timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(
        (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason));
          }),
      ),
    );
    const external = new AbortController();
    const p = fetchWithTimeout("/x", { signal: external.signal }, 60000);
    external.abort();
    await expect(p).rejects.toBeDefined();
  });

  test("e3f5b6 parseErrorResponse maps json message, error, plain text, empty and unreadable bodies", async () => {
    const json = (body) =>
      new Response(JSON.stringify(body), {
        headers: { "content-type": "application/json" },
      });
    await expect(
      parseErrorResponse(json({ message: "msg here" })),
    ).resolves.toBe("msg here");
    await expect(parseErrorResponse(json({ error: "err here" }))).resolves.toBe(
      "err here",
    );
    await expect(parseErrorResponse(new Response("plain text"))).resolves.toBe(
      "plain text",
    );
    await expect(parseErrorResponse(new Response(""))).resolves.toBe(
      "Request failed with status 200",
    );
    const broken = new Response("x");
    vi.spyOn(broken, "text").mockRejectedValue(new Error("stream dead"));
    await expect(parseErrorResponse(broken)).resolves.toBe(
      "Request failed with status 200",
    );
  });
});

describe("formatFileSize", () => {
  test("f4a6c7 invalid inputs return dash", () => {
    expect(formatFileSize(-1)).toBe("-");
    expect(formatFileSize(NaN)).toBe("-");
    expect(formatFileSize(Infinity)).toBe("-");
    expect(formatFileSize("5")).toBe("-");
  });

  test("a5c8d9 bytes format with one decimal or integer rounding", () => {
    expect(formatFileSize(0)).toBe("0.0 B");
    expect(formatFileSize(500)).toBe("500 B");
    expect(formatFileSize(1024)).toBe("1.0 KB");
    expect(formatFileSize(1.4 * 1024 * 1024)).toBe("1.4 MB");
    expect(formatFileSize(23 * 1024 ** 3)).toBe("23 GB");
    expect(formatFileSize(9 * 1024 ** 3)).toBe("9.0 GB");
    // saturates at TB
    expect(formatFileSize(4096 * 1024 ** 4)).toBe("4096 TB");
  });
});

describe("formatUnixTime", () => {
  test("b6d9e0 invalid timestamps return dash", () => {
    expect(formatUnixTime(0)).toBe("-");
    expect(formatUnixTime(-5)).toBe("-");
    expect(formatUnixTime(NaN)).toBe("-");
    expect(formatUnixTime("x")).toBe("-");
  });

  test("c7e0f1 valid seconds map to a localized date", () => {
    const result = formatUnixTime(1700000000);
    expect(result).toBe(new Date(1700000000 * 1000).toLocaleDateString());
    expect(result).not.toBe("-");
  });
});

describe("parseYouTubeVideoId", () => {
  test("d8f1a2 non-string and non-URL inputs return null", () => {
    expect(parseYouTubeVideoId(null)).toBeNull();
    expect(parseYouTubeVideoId(42)).toBeNull();
    expect(parseYouTubeVideoId({})).toBeNull();
    expect(parseYouTubeVideoId("not a url")).toBeNull();
    expect(parseYouTubeVideoId("  ")).toBeNull();
    expect(parseYouTubeVideoId("ftp://youtu.be/abc12345678")).toBeNull();
  });

  test("e9f2b3 accepts watch, youtu.be, embed, nocookie, shorts and live shapes", () => {
    const id = "dQw4w9WgXcQ";
    expect(parseYouTubeVideoId(`https://www.youtube.com/watch?v=${id}`)).toBe(
      id,
    );
    expect(
      parseYouTubeVideoId(`https://m.youtube.com/watch?v=${id}&t=90s`),
    ).toBe(id);
    expect(parseYouTubeVideoId(`https://youtu.be/${id}?si=x`)).toBe(id);
    expect(parseYouTubeVideoId(`https://youtube.com/embed/${id}`)).toBe(id);
    expect(
      parseYouTubeVideoId(`https://www.youtube-nocookie.com/embed/${id}`),
    ).toBe(id);
    expect(parseYouTubeVideoId(`https://www.youtube.com/shorts/${id}`)).toBe(
      id,
    );
    expect(parseYouTubeVideoId(`https://www.youtube.com/live/${id}`)).toBe(id);
    expect(parseYouTubeVideoId(`  https://youtu.be/${id}  `)).toBe(id);
  });

  test("f0a3c4 rejects other hosts and wrong id shapes", () => {
    expect(parseYouTubeVideoId("https://vimeo.com/12345678")).toBeNull();
    expect(
      parseYouTubeVideoId("https://evil.com/watch?v=dQw4w9WgXcQ"),
    ).toBeNull();
    expect(parseYouTubeVideoId("https://youtu.be/short-id")).toBeNull();
    expect(parseYouTubeVideoId("https://youtu.be/dQw4w9WgXcQx")).toBeNull();
    expect(parseYouTubeVideoId("https://youtube.com/watch?v=")).toBeNull();
    expect(
      parseYouTubeVideoId("https://youtube.com/playlist?list=PL123"),
    ).toBeNull();
    expect(
      parseYouTubeVideoId("https://youtube.com/embed/not-an-id!"),
    ).toBeNull();
    expect(
      parseYouTubeVideoId("https://notyoutube.com/watch?v=dQw4w9WgXcQ"),
    ).toBeNull();
    expect(
      parseYouTubeVideoId(
        "https://evil.youtube.com.evil.io/watch?v=dQw4w9WgXcQ",
      ),
    ).toBeNull();
  });

  test("a1b4d5 property: any id extracted is exactly 11 url-safe chars", () => {
    const idGen = fc
      .string({ minLength: 11, maxLength: 11 })
      .filter((s) => /^[A-Za-z0-9_-]{11}$/.test(s));
    fc.assert(
      fc.property(idGen, (id) => {
        expect(parseYouTubeVideoId(`https://youtu.be/${id}`)).toBe(id);
      }),
    );
  });
});
