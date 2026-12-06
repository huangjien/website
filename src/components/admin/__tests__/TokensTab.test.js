import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import TokensTab from "../TokensTab";
import { useRequest } from "ahooks";
import { fetchAdminResource } from "../../../lib/useAdminResource";

jest.mock("ahooks", () => ({
  useRequest: jest.fn(),
}));

jest.mock("../../../lib/useAdminResource", () => ({
  fetchAdminResource: jest.fn(),
}));

const future = Math.floor(Date.now() / 1000) + 86400;
const past = Math.floor(Date.now() / 1000) - 86400;

const tokens = [
  {
    id: "a".repeat(32),
    name: "website",
    scope: "read",
    expires_at: future,
    revoked_at: null,
  },
  {
    id: "b".repeat(32),
    name: "sync",
    scope: "write",
    expires_at: past,
    revoked_at: null,
  },
  {
    id: "c".repeat(32),
    name: "old",
    scope: "read",
    expires_at: past,
    revoked_at: past,
  },
];

const load = (data, overrides = {}) => {
  useRequest.mockReturnValue({
    data,
    loading: false,
    error: null,
    refresh: jest.fn(),
    ...overrides,
  });
};

describe("TokensTab", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchAdminResource.mockResolvedValue({});
  });

  it("renders the token table with name, scope, expiry and status", () => {
    load({ items: tokens });
    render(<TokensTab />);

    expect(screen.getAllByTestId("tokens-row")).toHaveLength(3);
    expect(screen.getAllByText("website").length).toBeGreaterThan(0);
    expect(screen.getAllByText("admin.tokens.active").length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText("admin.tokens.expired").length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText("admin.tokens.revoked").length).toBeGreaterThan(
      0,
    );
  });

  it("hides revoke for already revoked tokens", () => {
    load({ items: tokens });
    render(<TokensTab />);

    expect(screen.getAllByTestId("token-revoke")).toHaveLength(2);
  });

  it("creates a token and shows the plaintext exactly once", async () => {
    const refresh = jest.fn();
    load({ items: tokens }, { refresh });
    fetchAdminResource.mockResolvedValueOnce({ token: "id.secret" });
    render(<TokensTab />);

    fireEvent.change(screen.getByTestId("token-name"), {
      target: { value: "ci runner" },
    });
    fireEvent.click(screen.getByTestId("token-create"));

    await waitFor(() => {
      expect(screen.getByTestId("token-plaintext")).toHaveTextContent(
        "id.secret",
      );
    });
    expect(fetchAdminResource).toHaveBeenCalledWith("tokens", {
      method: "POST",
      body: { name: "ci runner", scope: "read", days: 30 },
    });
    expect(refresh).toHaveBeenCalled();
    expect(
      screen.getByText("admin.tokens.created_warning"),
    ).toBeInTheDocument();
  });

  it("surfaces creation errors inline", async () => {
    load({ items: [] });
    fetchAdminResource.mockRejectedValueOnce(
      new Error("请检查名称、权限和有效期（1–365 天）"),
    );
    render(<TokensTab />);

    fireEvent.change(screen.getByTestId("token-name"), {
      target: { value: "bad" },
    });
    fireEvent.click(screen.getByTestId("token-create"));

    await waitFor(() => {
      expect(screen.getByTestId("token-action-error")).toHaveTextContent(
        "请检查名称、权限和有效期（1–365 天）",
      );
    });
  });

  it("revokes through a confirmation dialog", async () => {
    const refresh = jest.fn();
    load({ items: tokens }, { refresh });
    fetchAdminResource.mockResolvedValueOnce({ revoked: "a".repeat(32) });
    render(<TokensTab />);

    fireEvent.click(screen.getAllByTestId("token-revoke")[0]);
    expect(
      screen.getByText("admin.tokens.revoke_confirm_title"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("global.confirm"));

    await waitFor(() => {
      expect(fetchAdminResource).toHaveBeenCalledWith(
        `tokens?id=${"a".repeat(32)}`,
        { method: "DELETE" },
      );
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the not-configured state when the admin key is missing", () => {
    load(null, {
      error: new Error("Data API is not configured"),
    });
    render(<TokensTab />);

    expect(screen.getByText("admin.tokens.not_configured")).toBeInTheDocument();
  });

  it("shows the empty state when there are no tokens", () => {
    load({ items: [] });
    render(<TokensTab />);

    expect(screen.getByText("admin.tokens.empty")).toBeInTheDocument();
  });
});
