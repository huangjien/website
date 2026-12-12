import { render, screen, fireEvent } from "@testing-library/react";
import { SmartImage } from "../SmartImage";

// Mock Skeleton
jest.mock("../ui/skeleton", () => {
  return function MockSkeleton({
    as: Tag = "div",
    variant: _variant,
    height: _height,
    lines: _lines,
    ...props
  }) {
    return <Tag data-testid='skeleton' {...props} />;
  };
});

describe("SmartImage Component", () => {
  const mockSrc = "https://example.com/image.jpg";
  const mockAlt = "Test Image";

  it("should render skeleton initially", () => {
    render(<SmartImage src={mockSrc} alt={mockAlt} />);
    expect(screen.getByTestId("skeleton")).toBeInTheDocument();
  });

  it("should render image with correct props", () => {
    render(<SmartImage src={mockSrc} alt={mockAlt} />);
    const img = screen.getByRole("img"); // Initially hidden but present
    expect(img).toHaveAttribute("src", mockSrc);
    expect(img).toHaveAttribute("alt", mockAlt);
  });

  it("should keep the image visible so the browser can paint it", () => {
    render(<SmartImage src={mockSrc} alt={mockAlt} />);
    const img = screen.getByRole("img");

    expect(img.className).not.toMatch(/opacity-0/);
    expect(img.className).not.toMatch(/hidden/);
  });

  it("should show image and hide skeleton on load", () => {
    render(<SmartImage src={mockSrc} alt={mockAlt} />);
    const img = screen.getByRole("img");

    fireEvent.load(img);

    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();
    expect(screen.getByTestId("smart-image")).toBeInTheDocument();
  });

  it("should retry with proxy URL on first error", () => {
    render(<SmartImage src={mockSrc} alt={mockAlt} />);
    const img = screen.getByRole("img");

    fireEvent.error(img);

    // Should still be loading/retrying (skeleton visible)
    expect(screen.getByTestId("skeleton")).toBeInTheDocument();

    // Image src should update to proxy
    const expectedProxyUrl = `/api/image-proxy?url=${encodeURIComponent(mockSrc)}`;
    expect(img).toHaveAttribute("src", expectedProxyUrl);
  });

  it("should render the proxy URL first for a private GitHub attachment", () => {
    const attachment = "https://github.com/user-attachments/assets/519c2516";
    render(<SmartImage src={attachment} alt='Attachment' />);
    const img = screen.getByRole("img");

    expect(img).toHaveAttribute(
      "src",
      `/api/image-proxy?url=${encodeURIComponent(attachment)}`,
    );
  });

  it("should fall back to the direct URL after the proxy fails", () => {
    render(<SmartImage src={mockSrc} alt={mockAlt} />);
    const img = screen.getByRole("img");

    fireEvent.error(img); // the image itself failed
    fireEvent.error(img); // the proxy failed

    const direct = screen.getByTestId("smart-image");
    expect(direct).toHaveAttribute("src", mockSrc);
    expect(direct).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it("should show fallback after the last attempt fails", () => {
    render(<SmartImage src={mockSrc} alt={mockAlt} />);
    const img = screen.getByRole("img");

    // First error (the image itself)
    fireEvent.error(img);
    // Second error (the proxy)
    fireEvent.error(img);
    // Third error (the direct URL again)
    fireEvent.error(screen.getByTestId("smart-image"));

    // Should show failure state
    expect(screen.getByText("Image failed to load")).toBeInTheDocument();
    expect(screen.getByText("Try direct link")).toBeInTheDocument();
    expect(screen.queryByTestId("smart-image")).not.toBeInTheDocument();
    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();
  });

  it("should render phrasing content so markdown paragraphs stay valid", () => {
    const { container } = render(<SmartImage src={mockSrc} alt={mockAlt} />);

    expect(container.querySelector("div")).toBeNull();
    expect(container.firstChild.tagName).toBe("SPAN");
  });

  it("should clear the placeholder for an image that is already loaded", () => {
    // A prerendered or cached image finishes loading before React attaches
    // the load handler, so the event never arrives.
    const complete = jest
      .spyOn(HTMLImageElement.prototype, "complete", "get")
      .mockReturnValue(true);

    render(<SmartImage src={mockSrc} alt={mockAlt} />);

    expect(screen.queryByTestId("skeleton")).not.toBeInTheDocument();

    complete.mockRestore();
  });
});
