import { render, screen, fireEvent } from "@testing-library/react";
import ProjectsTab from "../ProjectsTab";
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
  // Sorted by updated_at descending: brand-kit (newest) first.
  items: [
    { id: "the-last-leaf", updated_at: 1700000000 },
    { id: "brand-kit", updated_at: 1800000000 },
  ],
};

const filesList = {
  ...emptyList,
  items: [
    {
      path: "article.md",
      sha256: "a",
      size: 12259,
      media_type: "text/markdown",
    },
    {
      path: "assets/audio/scene.wav",
      sha256: "b",
      size: 2048,
      media_type: "audio/wav",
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
  });

  function openProject(name) {
    const link = [...screen.getAllByTestId("project-link")].find(
      (button) => button.textContent === name,
    );
    fireEvent.click(link);
  }

  it("drills into a project and shows tree plus preview panels", () => {
    load(projectsList, filesList);
    render(<ProjectsTab />);

    openProject("the-last-leaf");

    expect(screen.getByTestId("file-tree-panel")).toBeInTheDocument();
    expect(screen.getByTestId("file-preview-panel")).toBeInTheDocument();
    expect(screen.getByText("admin.projects.files_for")).toBeInTheDocument();
    // Root folder expanded, deeper one collapsed until opened.
    expect(screen.getByText("article.md")).toBeInTheDocument();
    expect(screen.getByText("audio")).toBeInTheDocument();
    expect(screen.queryByText("scene.wav")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("audio"));
    expect(screen.getByText("scene.wav")).toBeInTheDocument();
  });

  it("previews a project file with the project parameter", () => {
    load(projectsList, filesList);
    render(<ProjectsTab />);

    openProject("the-last-leaf");
    fireEvent.click(screen.getByText("article.md").closest("button"));

    const preview = screen.getByTestId("file-preview");
    expect(preview).toHaveTextContent("article.md");
    expect(
      screen
        .getByTestId("file-preview")
        .querySelector("a[href*='project=the-last-leaf']"),
    ).not.toBeNull();
  });

  it("returns to the master list via the back button", () => {
    load(projectsList, filesList);
    render(<ProjectsTab />);

    openProject("the-last-leaf");
    expect(screen.getByText("article.md")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("projects-back"));
    expect(screen.queryByText("article.md")).not.toBeInTheDocument();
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
    const list = { ...projectsList, hasMore: true, loadMore: jest.fn() };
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
