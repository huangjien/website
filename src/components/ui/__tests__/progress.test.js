import { render, screen } from "@testing-library/react";
import Progress from "../progress";

jest.mock("@radix-ui/react-progress", () => ({
  Root: ({ children, ...props }) => (
    <div data-testid='progress-root' {...props}>
      {children}
    </div>
  ),
  Indicator: ({ ...props }) => (
    <div data-testid='progress-indicator' {...props} />
  ),
}));

describe("progress ui", () => {
  it("renders the root with default size and value", () => {
    render(<Progress value={40} />);

    const root = screen.getByTestId("progress");
    expect(root).toHaveClass("h-3");
    expect(root).toHaveClass("rounded-full");
    expect(root).toHaveAttribute("value", "40");
  });

  it("applies sm and lg size classes", () => {
    const { rerender } = render(<Progress value={0} size='sm' />);
    expect(screen.getByTestId("progress")).toHaveClass("h-2");

    rerender(<Progress value={0} size='lg' />);
    expect(screen.getByTestId("progress")).toHaveClass("h-4");
  });

  it("merges className through cn (height override wins)", () => {
    render(<Progress value={0} className='h-6 custom-track' />);

    const root = screen.getByTestId("progress");
    expect(root).toHaveClass("h-6");
    expect(root).not.toHaveClass("h-3");
    expect(root).toHaveClass("custom-track");
  });

  it("spreads extra props onto the root", () => {
    render(<Progress value={10} aria-label='upload' />);

    expect(screen.getByTestId("progress")).toHaveAttribute(
      "aria-label",
      "upload",
    );
  });

  it("positions the determinate indicator by value", () => {
    render(<Progress value={40} />);

    const indicator = screen.getByTestId("progress-indicator");
    expect(indicator.style.transform).toBe("translateX(-60%)");
    expect(indicator).not.toHaveClass(
      "animate-[progress-indeterminate_1.5s_infinite]",
    );
  });

  it("treats a missing value as 0%", () => {
    render(<Progress />);

    expect(screen.getByTestId("progress-indicator").style.transform).toBe(
      "translateX(-100%)",
    );
  });

  it("renders an indeterminate track without a value", () => {
    render(<Progress isIndeterminate />);

    const root = screen.getByTestId("progress");
    expect(root).not.toHaveAttribute("value");

    const indicator = screen.getByTestId("progress-indicator");
    expect(indicator).toHaveClass(
      "animate-[progress-indeterminate_1.5s_infinite]",
    );
    expect(indicator.style.transform).toBe("translateX(-50%)");
  });

  it("ignores value while indeterminate", () => {
    render(<Progress value={70} isIndeterminate />);

    expect(screen.getByTestId("progress")).not.toHaveAttribute("value");
    expect(screen.getByTestId("progress-indicator").style.transform).toBe(
      "translateX(-50%)",
    );
  });
});
