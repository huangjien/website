import { render, screen, fireEvent } from "@testing-library/react";
import AssetsTab from "../AssetsTab";
import { useAdminResource } from "../../../lib/useAdminResource";

jest.mock("../../../lib/useAdminResource", () => ({
  useAdminResource: jest.fn(),
}));

jest.mock("ahooks", () => ({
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
      path: "sfx/wave.mp3",
      sha256: "b",
      size: 5242880,
      media_type: "audio/mpeg",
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

  it("renders asset rows with path, size and media type", () => {
    render(<AssetsTab />);

    expect(screen.getAllByTestId("assets-row")).toHaveLength(2);
    expect(screen.getAllByText("brand/icon.png").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1.0 MB").length).toBeGreaterThan(0);
    expect(screen.getAllByText("5.0 MB").length).toBeGreaterThan(0);
    expect(screen.getAllByText("image/png").length).toBeGreaterThan(0);
  });

  it("filters rows by path search", () => {
    render(<AssetsTab />);

    fireEvent.change(screen.getByTestId("input"), {
      target: { value: "sfx" },
    });

    expect(screen.getAllByText("sfx/wave.mp3").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("brand/icon.png")).toHaveLength(0);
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
