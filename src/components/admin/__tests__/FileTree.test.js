import { render, screen, fireEvent } from "@testing-library/react";
import FileTree, { buildTree } from "../FileTree";

const items = [
  { path: "brand/icon.png" },
  { path: "brand/logo.svg" },
  { path: "readme.md" },
  { path: "audio/scene/voice.mp3" },
];

describe("buildTree", () => {
  it("nests files under implicit folders", () => {
    const root = buildTree(items);

    expect([...root.folders.keys()].sort()).toEqual(["audio", "brand"]);
    expect(root.files.map((f) => f.path)).toEqual(["readme.md"]);
    const brand = root.folders.get("brand");
    expect(brand.files.map((f) => f.path)).toEqual([
      "brand/icon.png",
      "brand/logo.svg",
    ]);
    expect(root.folders.get("audio").folders.get("scene").files).toHaveLength(
      1,
    );
  });

  it("ignores empty paths", () => {
    expect(buildTree([{ path: "" }, { path: undefined }]).files).toHaveLength(
      0,
    );
  });
});

describe("FileTree", () => {
  const onSelect = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders root folders expanded with their files", () => {
    render(<FileTree items={items} selectedPath={null} onSelect={onSelect} />);

    // Root folders expanded, so the nested scene/ folder renders too.
    expect(
      screen
        .getAllByTestId("tree-folder")
        .map((folder) => folder.dataset.path)
        .sort(),
    ).toEqual(["audio/", "audio/scene/", "brand/"]);
    expect(screen.getByText("icon.png")).toBeInTheDocument();
    expect(screen.getByText("readme.md")).toBeInTheDocument();
  });

  it("toggles folders open and closed", () => {
    render(<FileTree items={items} selectedPath={null} onSelect={onSelect} />);

    // audio/ is root level (expanded); scene/ below it is collapsed.
    expect(screen.getByText("scene")).toBeInTheDocument();
    expect(screen.queryByText("voice.mp3")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("scene"));
    expect(screen.getByText("voice.mp3")).toBeInTheDocument();

    fireEvent.click(screen.getByText("audio"));
    expect(screen.queryByText("voice.mp3")).not.toBeInTheDocument();
    expect(screen.queryByText("scene")).not.toBeInTheDocument();
  });

  it("reports the full path of a clicked file and marks it selected", () => {
    render(
      <FileTree
        items={items}
        selectedPath='brand/icon.png'
        onSelect={onSelect}
      />,
    );

    const file = screen.getByText("icon.png").closest("button");
    expect(file).toHaveAttribute("data-path", "brand/icon.png");
    expect(file).toHaveAttribute("aria-current", "true");

    fireEvent.click(file);
    expect(onSelect).toHaveBeenCalledWith("brand/icon.png");
  });

  it("sorts files newest-first within a level, path as tiebreaker", () => {
    render(
      <FileTree
        items={[
          { path: "a/old.txt", updated_at: 100 },
          { path: "a/new.txt", updated_at: 200 },
          { path: "a/mid.txt", updated_at: 100 },
        ]}
        selectedPath={null}
        onSelect={onSelect}
      />,
    );

    expect(
      screen.getAllByTestId("tree-file").map((file) => file.dataset.path),
    ).toEqual(["a/new.txt", "a/mid.txt", "a/old.txt"]);
  });
});
