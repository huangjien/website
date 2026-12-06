import { render, screen, fireEvent } from "@testing-library/react";
import BacklogTab from "../BacklogTab";
import { useRequest } from "ahooks";
import { fetchAdminResource } from "../../../lib/useAdminResource";

jest.mock("ahooks", () => ({
  useRequest: jest.fn(),
  useDebounceEffect: jest.fn((effect, deps) => {
    const React = require("react");
    // eslint-disable-next-line react-hooks/exhaustive-deps
    React.useEffect(() => effect(), deps);
  }),
}));

jest.mock("../../../lib/useAdminResource", () => ({
  fetchAdminResource: jest.fn(),
}));

const ideas = [
  {
    id: "idea-1",
    topic: "Video factory",
    status: "doing",
    note: "Automate rendering",
    anchors: ["render", "pipeline"],
    created: "2026-11-01",
  },
  {
    id: "idea-2",
    topic: "Podcast feed",
    status: "idea",
    note: "Weekly episodes",
  },
];

const load = (data) => {
  useRequest.mockReturnValue({
    data,
    loading: false,
    error: null,
    refresh: jest.fn(),
  });
};

describe("BacklogTab", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchAdminResource.mockResolvedValue({});
  });

  it("defaults to the candidate filter (idea + proposed only)", () => {
    load({ schema: "backlog/1", ideas, parseError: null });
    render(<BacklogTab />);

    // "doing" is filtered out by the candidate default.
    const cards = screen.getAllByTestId("backlog-card");
    expect(cards).toHaveLength(1);
    expect(screen.getAllByText("Podcast feed").length).toBeGreaterThan(0);
    expect(screen.queryByText("Video factory")).not.toBeInTheDocument();
  });

  it("shows every idea when the All status is chosen", () => {
    load({ schema: "backlog/1", ideas, parseError: null });
    render(<BacklogTab />);

    fireEvent.change(screen.getByTestId("select"), { target: { value: "" } });

    expect(screen.getAllByTestId("backlog-card")).toHaveLength(2);
    expect(screen.getAllByText("Video factory").length).toBeGreaterThan(0);
    expect(screen.getAllByText("doing").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Automate rendering").length).toBeGreaterThan(0);
    expect(screen.getAllByText("render").length).toBeGreaterThan(0);
  });

  it("collapses long content behind a details element", () => {
    load({
      schema: "backlog/1",
      ideas: [{ ...ideas[1], content: "line one\nline two" }],
      parseError: null,
    });
    const { container } = render(<BacklogTab />);

    const details = container.querySelector("details");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    expect(details.textContent).toContain("line one");
  });

  it("filters by status through the select", () => {
    load({ schema: "backlog/1", ideas, parseError: null });
    render(<BacklogTab />);

    fireEvent.change(screen.getByTestId("select"), {
      target: { value: "doing" },
    });

    expect(screen.getAllByText("Video factory").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Podcast feed")).toHaveLength(0);
  });

  it("filters by search text across topic and note", () => {
    load({ schema: "backlog/1", ideas, parseError: null });
    render(<BacklogTab />);

    const input = screen.getByTestId("input");
    fireEvent.change(input, { target: { value: "episodes" } });

    expect(screen.getAllByText("Podcast feed").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Video factory")).toHaveLength(0);
  });

  it("shows the empty state when no ideas match", () => {
    load({ schema: "backlog/1", ideas: [], parseError: null });
    render(<BacklogTab />);

    expect(screen.getByText("admin.backlog.empty")).toBeInTheDocument();
  });

  it("shows a parse error card when the document cannot be parsed", () => {
    load({ schema: "", ideas: [], parseError: "parse_failed" });
    render(<BacklogTab />);

    expect(screen.getByTestId("tab-error")).toBeInTheDocument();
    expect(screen.getByText("admin.backlog.parse_error")).toBeInTheDocument();
  });

  it("shows an error card with retry on request failure", () => {
    useRequest.mockReturnValue({
      data: null,
      loading: false,
      error: new Error("Data API error: unauthorized"),
      refresh: jest.fn(),
    });
    render(<BacklogTab />);

    expect(
      screen.getByText("Data API error: unauthorized"),
    ).toBeInTheDocument();
    expect(screen.getByText("admin.retry")).toBeInTheDocument();
  });

  it("shows skeleton rows on first load", () => {
    useRequest.mockReturnValue({
      data: null,
      loading: true,
      error: null,
      refresh: jest.fn(),
    });
    render(<BacklogTab />);

    expect(screen.getByTestId("tab-loading")).toBeInTheDocument();
  });
});
