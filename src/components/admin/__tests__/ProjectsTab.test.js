import { render, screen, fireEvent } from "@testing-library/react";
import ProjectsTab from "../ProjectsTab";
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

const emptyList = {
  items: [],
  loading: false,
  error: null,
  refresh: jest.fn(),
  hasMore: false,
  loadMore: null,
};

const projectsList = {
  ...emptyList,
  items: [{ id: "the-last-leaf" }, { id: "brand-kit" }],
};

const filesList = {
  ...emptyList,
  items: [
    {
      path: "storyboard.md",
      sha256: "a",
      size: 2048,
      media_type: "text/markdown",
    },
    {
      path: "voice/wave.json",
      sha256: "b",
      size: 1536,
      media_type: "application/json",
    },
  ],
};

const load = (projects, files) => {
  useAdminResource.mockImplementation((resource) =>
    resource === "projects" ? projects : files,
  );
};

describe("ProjectsTab", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders project ids with a total count", () => {
    load(projectsList, emptyList);
    render(<ProjectsTab />);

    expect(screen.getAllByTestId("projects-row")).toHaveLength(2);
    expect(screen.getAllByText("the-last-leaf").length).toBeGreaterThan(0);
    expect(screen.getByText("global.total")).toBeInTheDocument();
  });

  it("drills into a project and lists its files with sizes", () => {
    load(projectsList, filesList);
    render(<ProjectsTab />);

    fireEvent.click(screen.getAllByTestId("project-link")[0]);

    expect(screen.getByText("admin.projects.files_for")).toBeInTheDocument();
    expect(screen.getAllByText("storyboard.md").length).toBeGreaterThan(0);
    expect(screen.getAllByText("2.0 KB").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1.5 KB").length).toBeGreaterThan(0);
    expect(screen.getAllByText("text/markdown").length).toBeGreaterThan(0);
  });

  it("returns to the master list via the back button", () => {
    load(projectsList, filesList);
    render(<ProjectsTab />);

    fireEvent.click(screen.getAllByTestId("project-link")[0]);
    expect(screen.getAllByText("storyboard.md").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId("projects-back"));
    expect(screen.queryAllByText("storyboard.md")).toHaveLength(0);
    expect(screen.getAllByText("the-last-leaf").length).toBeGreaterThan(0);
  });

  it("filters the master list by search", () => {
    load(projectsList, emptyList);
    render(<ProjectsTab />);

    fireEvent.change(screen.getByTestId("input"), {
      target: { value: "brand" },
    });

    expect(screen.getAllByText("brand-kit").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("the-last-leaf")).toHaveLength(0);
  });

  it("shows load more when the API returns a cursor", () => {
    const list = {
      ...projectsList,
      hasMore: true,
      loadMore: jest.fn(),
    };
    load(list, emptyList);
    render(<ProjectsTab />);

    fireEvent.click(screen.getByTestId("load-more"));
    expect(list.loadMore).toHaveBeenCalledTimes(1);
  });

  it("shows the empty state when there are no projects", () => {
    load(emptyList, emptyList);
    render(<ProjectsTab />);

    expect(screen.getAllByText("admin.projects.empty").length).toBeGreaterThan(
      0,
    );
  });

  it("shows an error card on request failure", () => {
    load(
      { ...emptyList, error: new Error("Data API error: unauthorized") },
      emptyList,
    );
    render(<ProjectsTab />);

    expect(screen.getByTestId("tab-error")).toBeInTheDocument();
  });
});
