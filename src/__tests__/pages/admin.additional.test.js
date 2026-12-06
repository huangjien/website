import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AdminPage from "../../pages/admin/[tab]";

const mockRouter = { isReady: true, query: { tab: "settings" } };

// Mocks
jest.mock("next/router", () => ({
  useRouter: () => mockRouter,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k, opts) => opts?.defaultValue ?? k }),
}));

jest.mock("ahooks", () => ({
  useTitle: jest.fn(),
  useDebounceEffect: jest.fn((effect, deps) => {
    const React = require("react");
    // Test shim: execute the debounced effect through a normal effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    React.useEffect(() => effect(), deps);
  }),
}));

jest.mock("next/navigation", () => ({
  usePathname: jest.fn(),
}));

jest.mock("../../lib/useSettings", () => ({
  useSettings: jest
    .fn()
    .mockReturnValue({ settings: [], updateSetting: jest.fn() }),
}));

// next-auth client hook for component rendering
jest.mock("next-auth/react", () => ({
  useSession: jest.fn(),
  signIn: jest.fn(),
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

jest.mock("react-icons/bi", () => ({
  BiSearch: () => <div data-testid='search-icon' />,
  BiCog: () => <div data-testid='cog-icon' />,
  BiListUl: () => <div data-testid='list-icon' />,
  BiFolder: () => <div data-testid='folder-icon' />,
  BiImage: () => <div data-testid='image-icon' />,
  BiKey: () => <div data-testid='key-icon' />,
}));

describe("Admin Page additional coverage", () => {
  const { useSession, signIn } = require("next-auth/react");
  const { usePathname } = require("next/navigation");

  beforeEach(() => {
    jest.clearAllMocks();
    usePathname.mockReturnValue("/");
    mockRouter.query = { tab: "settings" };
  });

  it("shows loading state when session status is loading", () => {
    useSession.mockReturnValue({ status: "loading", data: null });
    render(<AdminPage />);
    expect(screen.getByText(/Loading.../i)).toBeInTheDocument();
  });

  it("requires login when unauthenticated and triggers signIn on click", async () => {
    const user = userEvent.setup();
    useSession.mockReturnValue({ status: "unauthenticated", data: null });
    render(<AdminPage />);
    expect(screen.getByText(/Please login/i)).toBeInTheDocument();
    const btn = screen.getByRole("button", { name: /Login/i });
    await user.click(btn);
    expect(signIn).toHaveBeenCalled();
  });
});
