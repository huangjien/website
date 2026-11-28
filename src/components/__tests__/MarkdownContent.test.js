import { render, screen } from "@testing-library/react";

// The repo-wide Jest stub for react-markdown does not parse markdown, so
// the component mapping is tested through the exported overrides.
import { YouTubeAnchor, YouTubeIframe } from "../MarkdownContent";

describe("YouTubeAnchor", () => {
  it("embeds a YouTube href", () => {
    render(
      <YouTubeAnchor href='https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5'>
        Watch
      </YouTubeAnchor>,
    );

    expect(screen.getByTitle("Watch")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
  });

  it("keeps a normal anchor with its attributes", () => {
    render(
      <YouTubeAnchor href='https://example.com' className='external'>
        Outside
      </YouTubeAnchor>,
    );

    const link = screen.getByRole("link", { name: "Outside" });
    expect(link.getAttribute("href")).toBe("https://example.com");
    expect(link).toHaveClass("external");
  });

  it("falls back to the default title when the link has no text", () => {
    render(
      <YouTubeAnchor href='https://youtu.be/dQw4w9WgXcQ'>{[]}</YouTubeAnchor>,
    );

    expect(screen.getByTitle("YouTube video dQw4w9WgXcQ")).toBeInTheDocument();
  });
});

describe("YouTubeIframe", () => {
  it("re-renders a YouTube iframe through the embed component", () => {
    render(
      <YouTubeIframe
        src='https://www.youtube.com/embed/dQw4w9WgXcQ'
        title='Raw frame'
      />,
    );

    expect(screen.getByTitle("Raw frame")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
  });

  it("drops an iframe pointing at another host", () => {
    const { container } = render(
      <YouTubeIframe src='https://evil.example.com/frame' />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("drops an iframe with a hostile src", () => {
    const { container } = render(<YouTubeIframe src='javascript:alert(1)' />);

    expect(container).toBeEmptyDOMElement();
  });
});
