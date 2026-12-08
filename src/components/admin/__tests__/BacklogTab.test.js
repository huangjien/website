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
    note: "原文链接：https://zh.wikisource.org/zh-hans/聊齋志異/第12卷#毛大福",
    source: "manual",
    links: [{ label: "yt-en", url: "https://example.com/feed" }],
    judge: {
      score: "47",
      rank: "47",
      judged_at: "2026-12-06T11:43:55.198Z",
    },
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

  it("sorts ideas newest first by updated date", () => {
    load({
      schema: "backlog/1",
      ideas: [
        { id: "old", topic: "Old idea", status: "idea", created: "2026-01-15" },
        { id: "new", topic: "New idea", status: "idea", created: "2026-12-01" },
        { id: "mid", topic: "Mid idea", status: "idea", updated: "2026-06-01" },
      ],
      parseError: null,
    });
    render(<BacklogTab />);

    expect(
      [...screen.getAllByTestId("backlog-card")].map(
        (card) => card.querySelector("h3").textContent,
      ),
    ).toEqual(["New idea", "Mid idea", "Old idea"]);
  });

  it("renders run receipts and in-progress markers from progress", () => {
    load({
      schema: "backlog/1",
      parseError: null,
      ideas: [
        {
          id: "mid-run",
          topic: "Render in flight",
          status: "idea",
          project: "demo",
          progress: {
            "make-zh": "2026-12-08T18:00:00.000Z",
            "make-zh.partial":
              '{"done":["sync-storyboard"],"stopped":"render-preview","at":"2026-12-08T18:20:36.266Z"}',
          },
        },
      ],
    });
    render(<BacklogTab />);

    expect(screen.getByText("project: demo")).toBeInTheDocument();
    expect(screen.getByText("✓ make-zh")).toBeInTheDocument();
    expect(
      screen.getByText("⟳ make-zh · stopped at render-preview"),
    ).toBeInTheDocument();
  });

  it("filters by run receipts and in-progress state", () => {
    load({
      schema: "backlog/1",
      parseError: null,
      ideas: [
        {
          id: "done-run",
          topic: "Finished run",
          status: "idea",
          progress: { "make-zh": "2026-12-08T18:00:00.000Z" },
        },
        {
          id: "partial-run",
          topic: "Stopped run",
          status: "idea",
          progress: {
            "make-en.partial": '{"stopped":"render-preview"}',
          },
        },
      ],
    });
    render(<BacklogTab />);

    fireEvent.change(screen.getByTestId("select-runs"), {
      target: { value: "in_progress" },
    });
    expect(screen.getAllByTestId("backlog-card")).toHaveLength(1);
    expect(screen.getByText("Stopped run")).toBeInTheDocument();
    expect(screen.queryByText("Finished run")).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId("select-runs"), {
      target: { value: "receipts" },
    });
    expect(screen.getAllByTestId("backlog-card")).toHaveLength(1);
    expect(screen.getByText("Finished run")).toBeInTheDocument();
    expect(screen.queryByText("Stopped run")).not.toBeInTheDocument();
  });

  it("filters by linked project", () => {
    load({
      schema: "backlog/1",
      parseError: null,
      ideas: [
        {
          id: "linked",
          topic: "Has a project",
          status: "idea",
          project: "the-memento",
        },
        { id: "bare", topic: "No project", status: "idea" },
      ],
    });
    render(<BacklogTab />);

    fireEvent.change(screen.getByTestId("select-project"), {
      target: { value: "linked" },
    });
    expect(screen.getAllByTestId("backlog-card")).toHaveLength(1);
    expect(screen.getByText("Has a project")).toBeInTheDocument();
    expect(screen.queryByText("No project")).not.toBeInTheDocument();
  });

  it("renders idea content as markdown behind a details element", () => {
    load({
      schema: "backlog/1",
      ideas: [{ ...ideas[1], content: "## Layer one\n- point" }],
      parseError: null,
    });
    const { container } = render(<BacklogTab />);

    const details = container.querySelector("details");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    // Content renders through the markdown renderer, not a raw <pre>.
    expect(details.querySelector("[data-testid=markdown]")).not.toBeNull();
    expect(details.textContent).toContain("Layer one");
    expect(details.querySelector("pre")).toBeNull();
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
    fireEvent.change(input, { target: { value: "wikisource" } });

    expect(screen.getAllByText("Podcast feed").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Video factory")).toHaveLength(0);
  });

  it("shows the empty state when no ideas match", () => {
    load({ schema: "backlog/1", ideas: [], parseError: null });
    render(<BacklogTab />);

    expect(screen.getByText("admin.backlog.empty")).toBeInTheDocument();
  });

  it("shows a parse error card with the parser detail", () => {
    load({ schema: "", ideas: [], parseError: "unexpected line 12: foo" });
    render(<BacklogTab />);

    const card = screen.getByTestId("tab-error");
    expect(card.textContent).toContain("admin.backlog.parse_error");
    expect(card.textContent).toContain("unexpected line 12");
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
