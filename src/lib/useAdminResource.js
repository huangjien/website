import { useEffect, useState } from "react";
import { useRequest } from "ahooks";

/**
 * Fetch a JSON resource from the site's data-api proxy routes.
 * @param {string} resource - Path under /api/data-api/ (e.g. "assets").
 * @param {Object} [options]
 * @param {string} [options.method="GET"] - HTTP method.
 * @param {Object} [options.params] - Query parameters (empty values skipped).
 * @param {Object} [options.body] - JSON request body.
 * @returns {Promise<*>} Parsed JSON response.
 * @throws {Error} With the API error message when the response is not ok.
 */
export const fetchAdminResource = async (
  resource,
  { method = "GET", params = {}, body } = {},
) => {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.append(key, String(value));
    }
  });
  const qs = searchParams.toString();
  const hasBody = body !== undefined;
  const response = await fetch(
    `/api/data-api/${resource}${qs ? `?${qs}` : ""}`,
    {
      method,
      headers: hasBody ? { "Content-Type": "application/json" } : undefined,
      body: hasBody ? JSON.stringify(body) : undefined,
    },
  );
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      data?.error || `Request failed with status ${response.status}`,
    );
  }
  return response.status === 204 ? null : response.json();
};

/**
 * Cursor-paginated list hook over the data-api proxy. The first load
 * replaces `items`; `loadMore` appends the next page using the cursor
 * returned by the API (`next`).
 * @param {string|null} resource - Path under /api/data-api/, or null to
 *   stay idle (no request until the resource becomes non-null).
 * @param {Object} [options]
 * @param {number} [options.limit=100] - Page size forwarded to the API.
 * @returns {{items: Array, loading: boolean, error: Error, refresh: Function, loadMore: Function|null, hasMore: boolean}}
 */
export const useAdminResource = (resource, { limit = 100 } = {}) => {
  const [items, setItems] = useState([]);
  const [next, setNext] = useState(null);

  // Auto-runs on mount for a non-null resource; consumers remount (key)
  // when the resource changes so the mount-time fetch re-fires. null stays
  // idle for conditionally rendered lists.
  const { loading, error, run } = useRequest(
    async (after) => fetchAdminResource(resource, { params: { limit, after } }),
    {
      manual: !resource,
      onSuccess: (data, params) => {
        const page = Array.isArray(data?.items) ? data.items : [];
        setItems((previous) => (params?.[0] ? [...previous, ...page] : page));
        setNext(data?.next ?? null);
      },
    },
  );

  useEffect(() => {
    setItems([]);
    setNext(null);
  }, [resource]);

  return {
    items,
    loading,
    error,
    refresh: () => {
      if (resource) run();
    },
    hasMore: Boolean(next),
    loadMore: next ? () => run(next) : null,
  };
};
