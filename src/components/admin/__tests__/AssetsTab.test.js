import { render, screen, fireEvent } from "@testing-library/react";
import AssetsTab from "../AssetsTab";
import { useAdminResource } from "../../../lib/useAdminResource";

jest.mock("../../../lib/useAdminResource", () => ({
  useAdminResource: jest.fn(),
}));

jest.mock("ahooks", () => ({
  useRequest: jest.fn(() => ({
    loading: false,
    data: null,
    error: null,
    refresh: jest.fn(),
  })),
  useDebounceEffect: jest.fn((effect, deps) => {
    const React = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps
    React.useEffect(() => effect(), deps);
  }),
}));

const list = {
  items: [
    {
      path: "brand/icon.png",
      sha256: "a",
      size: 1048576,
      media_type: "image/png",
    },
    {
      path: "brand/logo.svg",
      sha256: "c",
      size: 2048,
      media_type: "image/svg+xml",
    },
    {
      path: "notes/todo.txt",
      sha256: "b",
      size: 5242880,
      media_type: "text/plain",
    },
  ],
  loading: false,
  error: null,
  refresh: jest.fn(),
  hasMore: false,
  loadMore: null,
};

describe("AssetsTab", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAdminResource.mockReturnValue(list);
  });

  it("renders the folder tree with root folders expanded", () => {
    render(<AssetsTab />);

    const folders = screen.getAllByTestId("tree-folder");
    expect(folders.map((folder) => folder.dataset.path)).toEqual([
      "brand/",
      "notes/",
    ]);
    expect(screen.getByText("todo.txt")).toBeInTheDocument();
  });

  it("previews a selected file on the right with the proxy url", () => {
    render(<AssetsTab />);

    fireEvent.click(screen.getByText("icon.png").closest("button"));

    const img = screen.getByTestId("preview-image");
    expect(img).toHaveAttribute(
      "src",
      "/api/data-api/file?path=brand%2Ficon.png",
    );
    expect(screen.getByText("1.0 MB · image/png")).toBeInTheDocument();
  });

  it("filters the tree by path search", () => {
    render(<AssetsTab />);

    fireEvent.change(screen.getByTestId("input"), {
      target: { value: "todo" },
    });

    expect(screen.getByText("todo.txt")).toBeInTheDocument();
    expect(screen.queryByText("icon.png")).not.toBeInTheDocument();
  });

  it("loads the next page through the cursor", () => {
    const loadMore = jest.fn();
    useAdminResource.mockReturnValue({ ...list, hasMore: true, loadMore });
    render(<AssetsTab />);

    fireEvent.click(screen.getByTestId("load-more"));
    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  it("shows the empty state when there are no assets", () => {
    useAdminResource.mockReturnValue({ ...list, items: [] });
    render(<AssetsTab />);

    expect(screen.getByText("admin.assets.empty")).toBeInTheDocument();
  });

  it("shows an error card on request failure", () => {
    useAdminResource.mockReturnValue({
      ...list,
      items: [],
      error: new Error("Data API error: forbidden"),
    });
    render(<AssetsTab />);

    expect(screen.getByTestId("tab-error")).toBeInTheDocument();
  });
});
