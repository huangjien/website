import { StrictMode } from "react";
import { render, waitFor, screen } from "@testing-library/react";
import { useAdminResource } from "../useAdminResource";

// Real ahooks (no module mock): guards against StrictMode breaking the
// hook's mount-time fetch — a regression found during browser smoke tests.
function Probe({ resource }) {
  const { items, error } = useAdminResource(resource);
  return (
    <div>
      <span data-testid='count'>{items.length}</span>
      <span data-testid='error'>{String(error?.message ?? "")}</span>
    </div>
  );
}

describe("useAdminResource under StrictMode (real ahooks)", () => {
  it("populates items for a non-null resource", async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({ items: [{ id: "a" }, { id: "b" }], next: null }),
      }),
    );

    render(
      <StrictMode>
        <Probe resource='projects' />
      </StrictMode>,
    );

    await waitFor(
      () => expect(screen.getByTestId("count")).toHaveTextContent("2"),
      { timeout: 3000 },
    );
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("re-fetches when a keyed consumer remounts with a new resource", async () => {
    global.fetch = jest.fn((url) =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            items: [{ id: url.includes("two") ? "two" : "one" }],
            next: null,
          }),
      }),
    );

    const { rerender } = render(
      <StrictMode>
        <Probe key='one' resource='projects/one/files' />
      </StrictMode>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("count")).toHaveTextContent("1"),
    );

    rerender(
      <StrictMode>
        <Probe key='two' resource='projects/two/files' />
      </StrictMode>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("count")).toHaveTextContent("1"),
    );
    expect(global.fetch).toHaveBeenLastCalledWith(
      "/api/data-api/projects/two/files?limit=100",
      expect.anything(),
    );
  });
});
