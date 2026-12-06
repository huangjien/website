import { renderHook, act } from "@testing-library/react";
import { fetchAdminResource, useAdminResource } from "../useAdminResource";
import { useRequest } from "ahooks";

jest.mock("ahooks", () => ({
  useRequest: jest.fn(),
}));

describe("fetchAdminResource", () => {
  const mockFetch = global.fetch;

  afterEach(() => {
    mockFetch.mockReset();
  });

  it("builds query string and returns parsed json", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ items: [1], next: null }),
    });

    await expect(
      fetchAdminResource("assets", { params: { limit: 100, after: "b" } }),
    ).resolves.toEqual({ items: [1], next: null });

    expect(mockFetch).toHaveBeenCalledWith(
      "/api/data-api/assets?limit=100&after=b",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("sends JSON body with POST", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: () => Promise.resolve({ token: "x" }),
    });

    await fetchAdminResource("tokens", {
      method: "POST",
      body: { name: "n" },
    });

    expect(mockFetch).toHaveBeenCalledWith(
      "/api/data-api/tokens",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "n" }),
      }),
    );
  });

  it("throws the API error message on failure", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: () => Promise.resolve({ error: "forbidden" }),
    });

    await expect(fetchAdminResource("backlog")).rejects.toThrow("forbidden");
  });

  it("falls back to a status message when the body is not json", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: () => Promise.reject(new Error("no body")),
    });

    await expect(fetchAdminResource("backlog")).rejects.toThrow(
      "Request failed with status 500",
    );
  });

  it("returns null for 204 responses", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, status: 204 });

    await expect(fetchAdminResource("tokens")).resolves.toBeNull();
  });
});

describe("useAdminResource", () => {
  let captured;

  beforeEach(() => {
    jest.clearAllMocks();
    captured = {};
    useRequest.mockImplementation((fetcher, options) => {
      captured = { fetcher, options };
      return {
        loading: false,
        error: null,
        refresh: jest.fn(),
        run: jest.fn(),
      };
    });
  });

  it("auto-runs for a non-null resource with per-resource cache key", () => {
    renderHook(() => useAdminResource("projects"));

    expect(captured.options.cacheKey).toBe("admin-projects");
    expect(captured.options.manual).toBe(false);
  });

  it("stays manual when the resource is null", () => {
    renderHook(() => useAdminResource(null));

    expect(captured.options.manual).toBe(true);
    expect(captured.options.cacheKey).toBe("admin-idle");
  });

  it("stays idle when the resource is null", () => {
    const run = jest.fn();
    useRequest.mockImplementation((fetcher, options) => {
      captured = { fetcher, options };
      return { loading: false, error: null, refresh: jest.fn(), run };
    });
    renderHook(() => useAdminResource(null));

    expect(captured.options.manual).toBe(true);
    expect(captured.options.cacheKey).toBe("admin-idle");
    expect(run).not.toHaveBeenCalled();
  });

  it("replaces items on first page and appends on load more", async () => {
    const { result } = renderHook(() => useAdminResource("assets"));

    await act(async () => {
      captured.options.onSuccess({ items: [{ path: "a" }], next: "a" }, []);
    });
    expect(result.current.items).toEqual([{ path: "a" }]);
    expect(result.current.hasMore).toBe(true);
    expect(typeof result.current.loadMore).toBe("function");

    await act(async () => {
      captured.options.onSuccess({ items: [{ path: "b" }], next: null }, ["a"]);
    });
    expect(result.current.items).toEqual([{ path: "a" }, { path: "b" }]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.loadMore).toBeNull();
  });

  it("tolerates responses without items", async () => {
    const { result } = renderHook(() => useAdminResource("assets"));

    await act(async () => {
      captured.options.onSuccess({}, []);
    });

    expect(result.current.items).toEqual([]);
  });

  it("forwards limit and cursor through the fetcher", async () => {
    renderHook(() => useAdminResource("assets", { limit: 5 }));
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ items: [] }),
    });

    await act(async () => {
      await captured.fetcher("cursor-1");
    });

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/data-api/assets?limit=5&after=cursor-1",
      expect.anything(),
    );
    global.fetch = mockFetchBase;
  });
});

const mockFetchBase = global.fetch;
