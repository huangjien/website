import { render, screen } from "@testing-library/react";
import { YouTubeEmbed } from "../YouTubeEmbed";

describe("YouTubeEmbed", () => {
  it("renders a nocookie iframe with the video id", () => {
    render(<YouTubeEmbed id='dQw4w9WgXcQ' />);

    const iframe = screen.getByTitle("YouTube video dQw4w9WgXcQ");
    expect(iframe.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
    expect(iframe.getAttribute("loading")).toBe("lazy");
    expect(iframe.hasAttribute("allowfullscreen")).toBe(true);
  });

  it("uses the provided title for accessibility", () => {
    render(<YouTubeEmbed id='dQw4w9WgXcQ' title='My talk' />);

    expect(screen.getByTitle("My talk")).toBeInTheDocument();
  });

  it("wraps the iframe in a responsive 16:9 container", () => {
    const { container } = render(<YouTubeEmbed id='dQw4w9WgXcQ' />);

    expect(container.firstChild).toHaveClass("aspect-video");
  });
});
