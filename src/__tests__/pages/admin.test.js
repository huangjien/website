import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminPage from "../../pages/admin/[tab]";
import { useSession } from "next-auth/react";
import { useTitle } from "ahooks";
import { useSettings } from "../../lib/useSettings";

const mockRouter = { isReady: true, query: { tab: "settings" } };
jest.mock("next/router", () => ({
  useRouter: () => mockRouter,
}));

// Mock next-auth/react
jest.mock("next-auth/react", () => ({
  useSession: jest.fn(),
  signIn: jest.fn(),
}));

// Mock ahooks
jest.mock("ahooks", () => ({
  useTitle: jest.fn(),
  useDebounceEffect: jest.fn((effect, deps) => {
    const React = require("react");
    // Test shim: execute the debounced effect through a normal effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    React.useEffect(() => effect(), deps);
  }),
}));

// Mock useSettings
jest.mock("../../lib/useSettings", () => ({
  useSettings: jest.fn(),
}));

// Sibling tabs are covered by their own suites; stub them here.
jest.mock("../../components/admin/BacklogTab", () => () => (
  <div data-testid='backlog-tab-stub' />
));
jest.mock("../../components/admin/ProjectsTab", () => () => (
  <div data-testid='projects-tab-stub' />
));
jest.mock("../../components/admin/AssetsTab", () => () => (
  <div data-testid='assets-tab-stub' />
));
jest.mock("../../components/admin/TokensTab", () => () => (
  <div data-testid='tokens-tab-stub' />
));

// Mock react-icons (used as startContent and tab icons)
jest.mock("react-icons/bi", () => ({
  BiSearch: () => <div data-testid='search-icon' />,
  BiCog: () => <div data-testid='cog-icon' />,
  BiListUl: () => <div data-testid='list-icon' />,
  BiFolder: () => <div data-testid='folder-icon' />,
  BiImage: () => <div data-testid='image-icon' />,
  BiKey: () => <div data-testid='key-icon' />,
}));

describe("Admin Page Component (shadcn/ui)", () => {
  const mockUpdateSetting = jest.fn();
  const mockSettings = [
    { id: 1, name: "theme", value: "light" },
    { id: 2, name: "language", value: "en" },
    { id: 3, name: "autoSave", value: "true" },
    { id: 4, name: "notifications", value: "false" },
    { id: 5, name: "fontSize", value: "medium" },
    { id: 6, name: "layout", value: "grid" },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockRouter.query = { tab: "settings" };
    useSession.mockReturnValue({
      data: { user: { name: "Test User", email: "test@example.com" } },
      status: "authenticated",
    });
    useSettings.mockReturnValue({
      settings: mockSettings,
      updateSetting: mockUpdateSetting,
    });
  });

  it("renders settings tab with input, table, and pagination", () => {
    render(<AdminPage />);

    expect(screen.getByTestId("input")).toBeInTheDocument();
    expect(screen.getByTestId("table")).toBeInTheDocument();
    expect(screen.getByTestId("pagination")).toBeInTheDocument();
  });

  it("renders no app header above the tab bar", () => {
    render(<AdminPage />);

    expect(
      document.querySelector(".hallmark-app-header"),
    ).not.toBeInTheDocument();
  });

  it("sets page title using useTitle hook", () => {
    render(<AdminPage />);
    expect(useTitle).toHaveBeenCalledWith("header.admin");
  });

  it("renders the five tab links with active state", () => {
    render(<AdminPage />);

    ["settings", "backlog", "projects", "assets", "tokens"].forEach((id) => {
      expect(screen.getByTestId(`admin-tab-${id}`)).toHaveAttribute(
        "href",
        `/admin/${id}`,
      );
    });
    expect(screen.getByTestId("admin-tab-settings")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByTestId("admin-tab-backlog")).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("renders the routed tab component for a deep link", () => {
    mockRouter.query = { tab: "tokens" };
    render(<AdminPage />);

    expect(screen.getByTestId("tokens-tab-stub")).toBeInTheDocument();
    expect(screen.getByTestId("admin-tab-tokens")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("renders nothing until the router is ready", () => {
    mockRouter.isReady = false;
    const { container } = render(<AdminPage />);
    expect(container).toBeEmptyDOMElement();
    mockRouter.isReady = true;
  });

  it("renders 404 for an unknown tab segment", () => {
    mockRouter.query = { tab: "nope" };
    render(<AdminPage />);

    expect(screen.getByText("404")).toBeInTheDocument();
    expect(
      screen.getByText(/This page could not be found/i),
    ).toBeInTheDocument();
  });

  it("renders search input with i18n placeholder", () => {
    render(<AdminPage />);
    const input = screen.getByTestId("input");
    expect(input).toHaveAttribute("placeholder", "global.search");
  });

  it("renders table headers and body", () => {
    render(<AdminPage />);
    const table = screen.getByTestId("table");
    expect(table).toHaveAttribute("aria-label", "Settings");

    // Column titles
    expect(screen.getAllByText("column.title.key").length).toBeGreaterThan(0);
    expect(screen.getAllByText("column.title.value").length).toBeGreaterThan(0);
  });

  it("displays settings in the table (first page)", () => {
    render(<AdminPage />);

    // First page shows first 5 items
    expect(screen.getAllByText("theme").length).toBeGreaterThan(0);
    expect(screen.getAllByText("language").length).toBeGreaterThan(0);
    expect(screen.getAllByText("autoSave").length).toBeGreaterThan(0);
    expect(screen.getAllByText("notifications").length).toBeGreaterThan(0);
    expect(screen.getAllByText("fontSize").length).toBeGreaterThan(0);
    // layout is on page 2
    expect(screen.queryByText("layout")).not.toBeInTheDocument();
  });

  it("displays setting values correctly (first page)", () => {
    render(<AdminPage />);

    expect(screen.getAllByText("light").length).toBeGreaterThan(0);
    expect(screen.getAllByText("en").length).toBeGreaterThan(0);
    expect(screen.getAllByText("true").length).toBeGreaterThan(0);
    expect(screen.getAllByText("false").length).toBeGreaterThan(0);
    expect(screen.getAllByText("medium").length).toBeGreaterThan(0);
    // grid is on page 2
    expect(screen.queryByText("grid")).not.toBeInTheDocument();
  });

  it("handles search input changes and filters results", async () => {
    const user = userEvent.setup();
    render(<AdminPage />);

    const input = screen.getByTestId("input");
    await user.type(input, "lang");

    expect(screen.getAllByText("language").length).toBeGreaterThan(0);
    expect(screen.queryByText("theme")).not.toBeInTheDocument();
  });

  it("clears search via clear button", async () => {
    const user = userEvent.setup();
    render(<AdminPage />);

    const input = screen.getByTestId("input");
    await user.type(input, "theme");
    const clearBtn = screen.getByLabelText("Clear");
    await user.click(clearBtn);

    // After clearing, the first page returns
    expect(screen.getAllByText("theme").length).toBeGreaterThan(0);
  });

  it("paginates with Prev/Next and shows total pages", async () => {
    const user = userEvent.setup();
    render(<AdminPage />);

    // total pages should be 2
    expect(screen.getByTestId("total-pages")).toHaveTextContent("2");

    // Go to next page
    await user.click(screen.getByTestId("next-page"));
    expect(screen.getByTestId("current-page")).toHaveTextContent("2");
    expect(screen.getAllByText("layout").length).toBeGreaterThan(0);

    // Go back to prev page
    await user.click(screen.getByTestId("prev-page"));
    expect(screen.getByTestId("current-page")).toHaveTextContent("1");
    expect(screen.queryByText("layout")).not.toBeInTheDocument();
  });

  it("rows per page selector resets to first page", () => {
    render(<AdminPage />);

    // Move to page 2 first
    fireEvent.click(screen.getByTestId("next-page"));
    expect(screen.getByTestId("current-page")).toHaveTextContent("2");

    // Change rows per page to 10 -> should reset page to 1
    const selector = screen.getByRole("combobox");
    fireEvent.change(selector, { target: { value: "10" } });
    expect(screen.getByTestId("current-page")).toHaveTextContent("1");
  });

  it("maintains search state across re-renders", async () => {
    const user = userEvent.setup();
    render(<AdminPage />);

    const input = screen.getByTestId("input");
    await user.type(input, "lay");

    // Filter narrows to 'layout'
    expect(screen.getAllByText("layout").length).toBeGreaterThan(0);

    // Re-render by changing rows per page
    const selector = screen.getByRole("combobox");
    fireEvent.change(selector, { target: { value: "5" } });

    // Search should persist
    expect(screen.getAllByText("layout").length).toBeGreaterThan(0);
  });
});
