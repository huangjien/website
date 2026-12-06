import { render, screen, waitFor } from "@testing-library/react";
import FilePreview, { filePreviewUrl, previewKind } from "../FilePreview";

const mockFetch = global.fetch;

describe("filePreviewUrl / previewKind", () => {
  it("builds same-origin urls for both namespaces", () => {
    expect(filePreviewUrl("brand/icon.png")).toBe(
      "/api/data-api/file?path=brand%2Ficon.png",
    );
    expect(filePreviewUrl("a/b.md", "the-last-leaf")).toBe(
      "/api/data-api/file?path=a%2Fb.md&project=the-last-leaf",
    );
  });

  it("classifies media types", () => {
    expect(previewKind("image/png")).toBe("image");
    expect(previewKind("audio/mpeg")).toBe("audio");
    expect(previewKind("video/mp4")).toBe("video");
    expect(previewKind("text/markdown")).toBe("markdown");
    expect(previewKind("application/octet-stream", "notes/a.md")).toBe(
      "markdown",
    );
    expect(previewKind("application/yaml")).toBe("text");
    expect(previewKind("application/octet-stream")).toBe("raw");
    expect(previewKind(undefined)).toBe("raw");
  });
});

describe("FilePreview", () => {
  afterEach(() => {
    mockFetch.mockReset();
  });

  it("shows a hint when nothing is selected", () => {
    render(<FilePreview file={null} />);

    expect(screen.getByTestId("preview-empty")).toHaveTextContent(
      "admin.preview.empty",
    );
  });

  it("renders images directly from the proxy url", () => {
    render(
      <FilePreview
        file={{ path: "brand/icon.png", media_type: "image/png", size: 402099 }}
      />,
    );

    const img = screen.getByTestId("preview-image");
    expect(img).toHaveAttribute(
      "src",
      "/api/data-api/file?path=brand%2Ficon.png",
    );
    expect(screen.getByText("393 KB · image/png")).toBeInTheDocument();
  });

  it("renders audio and video players", () => {
    const { rerender } = render(
      <FilePreview
        file={{ path: "a.mp3", media_type: "audio/mpeg", size: 1 }}
      />,
    );
    expect(screen.getByTestId("preview-audio")).toBeInTheDocument();

    rerender(
      <FilePreview
        file={{ path: "a.mp4", media_type: "video/mp4", size: 1 }}
      />,
    );
    expect(screen.getByTestId("preview-video")).toBeInTheDocument();
  });

  it("loads and shows plain text content", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: () => Promise.resolve("plain body"),
    });

    render(
      <FilePreview
        file={{ path: "a.txt", media_type: "text/plain", size: 12 }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("preview-text")).toHaveTextContent(
        "plain body",
      );
    });
    expect(screen.getByText("admin.preview.open_raw")).toBeInTheDocument();
  });

  it("renders markdown files with the markdown renderer", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: () => Promise.resolve("# Title\n\n- item"),
    });

    render(
      <FilePreview
        file={{ path: "a.md", media_type: "text/markdown", size: 12 }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("preview-markdown")).toBeInTheDocument();
    });
    // react-markdown is stubbed in jest, so the rendered body is the stub.
    expect(screen.getByTestId("markdown")).toHaveTextContent("# Title");
    expect(screen.queryByTestId("preview-text")).not.toBeInTheDocument();
  });

  it("notifies when a text file is truncated at 1 MB", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: () => Promise.resolve("x".repeat(1024 * 1024 + 10)),
    });

    render(
      <FilePreview
        file={{ path: "big.txt", media_type: "text/plain", size: 2 }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("admin.preview.truncated")).toBeInTheDocument();
    });
    expect(screen.getByTestId("preview-text").textContent).toHaveLength(
      1024 * 1024,
    );
  });

  it("falls back to a raw link for unsupported types", () => {
    render(
      <FilePreview
        file={{
          path: "a.bin",
          media_type: "application/octet-stream",
          size: 5,
        }}
      />,
    );

    expect(screen.getByTestId("preview-raw")).toBeInTheDocument();
    expect(screen.queryByTestId("preview-text")).not.toBeInTheDocument();
  });
});
