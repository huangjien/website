import { dataApiFetch } from "../dataApiClient";

global.fetch = jest.fn();

const jsonResponse = (status, body) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  });

const textResponse = (body) =>
  Promise.resolve({
    ok: true,
    status: 200,
    text: () => Promise.resolve(body),
    json: () => Promise.resolve({}),
  });

const cloudflareContextSymbol = Symbol.for("__cloudflare-context__");

describe("dataApiClient", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    fetch.mockReset();
    process.env = { ...originalEnv };
    // jest.env.setup loads .env.local; keep these tests hermetic.
    delete process.env.DATA_API_BASE_URL;
    delete process.env.DATA_API_TOKEN;
    delete process.env.DATA_API_ADMIN_KEY;
    process.env.DATA_API_TOKEN = "read-token";
    process.env.DATA_API_ADMIN_KEY = "admin-key";
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("fetches JSON with bearer token from default base URL", async () => {
    fetch.mockReturnValue(jsonResponse(200, { items: [], next: null }));

    const data = await dataApiFetch("/projects");

    expect(data).toEqual({ items: [], next: null });
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("https://data.huangjien.com/api/v1/projects?limit=100");
    expect(options.headers.Authorization).toBe("Bearer read-token");
  });

  it("joins base URL without double slash and respects DATA_API_BASE_URL", async () => {
    process.env.DATA_API_BASE_URL = "https://example.com/api/v1";
    fetch.mockReturnValue(jsonResponse(200, {}));

    await dataApiFetch("/assets");

    expect(fetch.mock.calls[0][0]).toBe(
      "https://example.com/api/v1/assets?limit=100",
    );
  });

  it("uses the admin key and worker-root path when admin is true", async () => {
    process.env.DATA_API_BASE_URL = "https://example.com/api/v1";
    fetch.mockReturnValue(jsonResponse(200, { items: [] }));

    await dataApiFetch("/admin/tokens/api", { admin: true });

    // The admin API lives at the worker origin root, outside /api/v1/.
    expect(fetch.mock.calls[0][0]).toBe(
      "https://example.com/admin/tokens/api?limit=100",
    );
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe(
      "Bearer admin-key",
    );
  });

  it("returns text when parse is text", async () => {
    fetch.mockReturnValue(textResponse("schema: backlog/1\n"));

    const text = await dataApiFetch("/backlog", { parse: "text" });

    expect(text).toBe("schema: backlog/1\n");
  });

  it("sends JSON body with content-type header", async () => {
    fetch.mockReturnValue(jsonResponse(201, { token: "x" }));

    await dataApiFetch("/admin/tokens/api", {
      method: "POST",
      body: { name: "website", scope: "read", days: 30 },
      admin: true,
    });

    const options = fetch.mock.calls[0][1];
    expect(options.method).toBe("POST");
    expect(options.headers["Content-Type"]).toBe("application/json");
    expect(options.body).toBe(
      JSON.stringify({ name: "website", scope: "read", days: 30 }),
    );
  });

  it("throws 500 ApiError when token env is missing", async () => {
    delete process.env.DATA_API_TOKEN;

    await expect(dataApiFetch("/projects")).rejects.toMatchObject({
      name: "ApiError",
      status: 500,
      message: "Data API is not configured",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("throws 500 ApiError when admin key env is missing", async () => {
    delete process.env.DATA_API_ADMIN_KEY;

    await expect(
      dataApiFetch("/admin/tokens/api", { admin: true }),
    ).rejects.toMatchObject({ status: 500 });
  });

  it("maps worker error code and status on non-2xx", async () => {
    fetch.mockReturnValue(jsonResponse(403, { error: "forbidden" }));

    await expect(dataApiFetch("/projects")).rejects.toMatchObject({
      status: 403,
      message: "Data API error: forbidden",
    });
  });

  it("maps admin-style Chinese error messages on non-2xx", async () => {
    fetch.mockReturnValue(jsonResponse(400, { error: "参数无效" }));

    await expect(
      dataApiFetch("/admin/tokens/api", {
        method: "POST",
        body: {},
        admin: true,
      }),
    ).rejects.toMatchObject({
      status: 400,
      message: "Data API error: 参数无效",
    });
  });

  it("falls back to status text when error body has no error field", async () => {
    fetch.mockReturnValue(jsonResponse(500, {}));

    await expect(dataApiFetch("/projects")).rejects.toMatchObject({
      status: 500,
      message: "Data API error: HTTP 500",
    });
  });

  it("throws 502 on network failure", async () => {
    fetch.mockRejectedValue(new Error("boom"));

    await expect(dataApiFetch("/projects")).rejects.toMatchObject({
      status: 502,
      message: "Data API unreachable",
    });
  });

  it("clamps limit into 1-500 with default 100", async () => {
    fetch.mockReturnValue(jsonResponse(200, {}));

    await dataApiFetch("/projects", { params: { limit: 0 } });
    await dataApiFetch("/projects", { params: { limit: 9999 } });
    await dataApiFetch("/projects", { params: { limit: 42 } });

    expect(fetch.mock.calls[0][0]).toContain("limit=1");
    expect(fetch.mock.calls[1][0]).toContain("limit=500");
    expect(fetch.mock.calls[2][0]).toContain("limit=42");
  });

  it("forwards the after cursor", async () => {
    fetch.mockReturnValue(jsonResponse(200, {}));

    await dataApiFetch("/projects", { params: { after: "cursor-1" } });

    expect(fetch.mock.calls[0][0]).toContain("after=cursor-1");
  });

  it("rejects after cursors longer than 2048 chars", async () => {
    await expect(
      dataApiFetch("/projects", { params: { after: "a".repeat(2049) } }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("service binding dispatch", () => {
  const originalEnv = process.env;
  let originalContext;

  beforeEach(() => {
    fetch.mockReset();
    process.env = { ...originalEnv };
    delete process.env.DATA_API_BASE_URL;
    process.env.DATA_API_TOKEN = "read-token";
    originalContext = globalThis[cloudflareContextSymbol];
  });

  afterEach(() => {
    if (originalContext === undefined) {
      delete globalThis[cloudflareContextSymbol];
    } else {
      globalThis[cloudflareContextSymbol] = originalContext;
    }
  });

  it("prefers the DATA_API service binding over the public endpoint", async () => {
    const bindingFetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ items: [] }),
      }),
    );
    globalThis[cloudflareContextSymbol] = {
      env: { DATA_API: { fetch: bindingFetch } },
    };

    const data = await dataApiFetch("/projects");

    expect(data).toEqual({ items: [] });
    expect(bindingFetch).toHaveBeenCalledWith(
      "https://data.huangjien.com/api/v1/projects?limit=100",
      expect.anything(),
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("falls back to the public endpoint when the binding fetch fails", async () => {
    const bindingFetch = jest.fn(() =>
      Promise.reject(new Error("binding down")),
    );
    globalThis[cloudflareContextSymbol] = {
      env: { DATA_API: { fetch: bindingFetch } },
    };
    fetch.mockResolvedValueOnce(
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ items: [{ id: "x" }], next: null }),
      }),
    );

    const data = await dataApiFetch("/projects");

    expect(data).toEqual({ items: [{ id: "x" }], next: null });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
