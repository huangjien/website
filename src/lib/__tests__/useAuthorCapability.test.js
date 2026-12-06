import { renderHook } from "@testing-library/react";
import { useAuthorCapability } from "../useAuthorCapability";
import { useRequest } from "ahooks";

jest.mock("ahooks", () => ({
  useRequest: jest.fn(),
}));

describe("useAuthorCapability", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  it("requests the author endpoint with cache settings", () => {
    useRequest.mockReturnValue({});

    renderHook(() => useAuthorCapability());

    expect(useRequest).toHaveBeenCalledTimes(1);
    const [service, options] = useRequest.mock.calls[0];
    expect(typeof service).toBe("function");
    expect(options).toEqual({
      cacheKey: "blog-author-capability",
      staleTime: 5 * 60 * 1000,
    });
  });

  it("coerces data flags into booleans", () => {
    useRequest.mockReturnValue({
      data: { authenticated: true, canPublish: 1 },
    });

    const { result } = renderHook(() => useAuthorCapability());

    expect(result.current.authenticated).toBe(true);
    expect(result.current.canPublish).toBe(true);
  });

  it("defaults to false flags when data is missing", () => {
    useRequest.mockReturnValue({ data: undefined });

    const { result } = renderHook(() => useAuthorCapability());

    expect(result.current.authenticated).toBe(false);
    expect(result.current.canPublish).toBe(false);
  });

  it("falsy flags stay false", () => {
    useRequest.mockReturnValue({
      data: { authenticated: false, canPublish: 0 },
    });

    const { result } = renderHook(() => useAuthorCapability());

    expect(result.current.authenticated).toBe(false);
    expect(result.current.canPublish).toBe(false);
  });

  it("passes loading, error and refresh through", () => {
    const refresh = jest.fn();
    const error = new Error("boom");
    useRequest.mockReturnValue({ loading: true, error, refresh });

    const { result } = renderHook(() => useAuthorCapability());

    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBe(error);
    expect(result.current.refresh).toBe(refresh);
  });

  describe("service", () => {
    const getService = () => useRequest.mock.calls[0][0];

    it("fetches /api/author and returns parsed json", async () => {
      useRequest.mockReturnValue({});
      renderHook(() => useAuthorCapability());
      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ authenticated: true }),
      });

      await expect(getService()).resolves.toEqual({ authenticated: true });
      expect(global.fetch).toHaveBeenCalledWith("/api/author");
    });

    it("throws when the response is not ok", async () => {
      useRequest.mockReturnValue({});
      renderHook(() => useAuthorCapability());
      global.fetch.mockResolvedValueOnce({ ok: false, status: 403 });

      await expect(getService()).rejects.toThrow(
        "Failed to verify publishing access",
      );
    });
  });
});
