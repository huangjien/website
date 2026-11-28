import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BlogEditor, BLOG_DRAFT_KEY } from "../BlogEditor";

jest.mock("react-markdown", () => ({ children }) => (
  <div data-testid='markdown-preview'>{children}</div>
));
jest.mock("rehype-raw", () => ({}));
jest.mock("remark-gfm", () => ({}));

const successfulResponse = {
  ok: true,
  status: 200,
  json: async () => ({
    id: 61,
    number: 61,
    title: "A thoughtful post",
    html_url: "https://github.com/huangjien-com/blog/issues/61",
  }),
};

describe("BlogEditor", () => {
  beforeEach(() => {
    localStorage.clear();
    global.fetch = jest.fn().mockResolvedValue(successfulResponse);
  });

  it("provides title, body, labels, preview, draft, and publish controls", () => {
    render(<BlogEditor />);

    expect(screen.getByLabelText("studio.field_title")).toBeInTheDocument();
    expect(screen.getByLabelText("studio.field_body")).toBeInTheDocument();
    expect(screen.getByLabelText("studio.add_label")).toBeInTheDocument();
    expect(screen.getByText("studio.preview")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "studio.save_draft" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "studio.publish" }),
    ).toBeInTheDocument();
    expect(screen.getByText("blog")).toBeInTheDocument();
  });

  it("adds and removes a custom label", async () => {
    const user = userEvent.setup();
    render(<BlogEditor />);

    await user.type(screen.getByLabelText("studio.add_label"), "programming");
    await user.keyboard("{Enter}");

    expect(screen.getByText("programming")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Remove programming label" }),
    );
    expect(screen.queryByText("programming")).not.toBeInTheDocument();
  });

  it("saves and restores a local draft", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<BlogEditor />);

    await user.type(screen.getByLabelText("studio.field_title"), "Draft title");
    await user.type(screen.getByLabelText("studio.field_body"), "Draft body");
    await user.click(screen.getByRole("button", { name: "studio.save_draft" }));

    expect(JSON.parse(localStorage.getItem(BLOG_DRAFT_KEY))).toEqual(
      expect.objectContaining({ title: "Draft title", body: "Draft body" }),
    );

    unmount();
    render(<BlogEditor />);
    expect(screen.getByLabelText("studio.field_title")).toHaveValue(
      "Draft title",
    );
    expect(screen.getByLabelText("studio.field_body")).toHaveValue(
      "Draft body",
    );
  });

  it("confirms and publishes an issue with user-selected labels", async () => {
    const user = userEvent.setup();
    render(<BlogEditor />);

    await user.type(
      screen.getByLabelText("studio.field_title"),
      "A thoughtful post",
    );
    await user.type(
      screen.getByLabelText("studio.field_body"),
      "# Hello world",
    );
    await user.type(screen.getByLabelText("studio.add_label"), "AI");
    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "studio.publish" }));

    expect(screen.getByText("studio.confirm_title")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "studio.confirm_publish" }),
    );

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/issues",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          title: "A thoughtful post",
          body: "# Hello world",
          labels: ["AI"],
        }),
      }),
    );
    expect(
      await screen.findByText("studio.published_title"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "studio.open_in_github" }),
    ).toHaveAttribute(
      "href",
      "https://github.com/huangjien-com/blog/issues/61",
    );
  });

  it("does not lose content when publishing fails", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      headers: { get: () => null },
      json: async () => ({ error: "Forbidden" }),
    });
    const user = userEvent.setup();
    render(<BlogEditor />);

    await user.type(screen.getByLabelText("studio.field_title"), "Keep me");
    await user.type(
      screen.getByLabelText("studio.field_body"),
      "Important body",
    );
    await user.click(screen.getByRole("button", { name: "studio.publish" }));
    await user.click(
      screen.getByRole("button", { name: "studio.confirm_publish" }),
    );

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText("studio.field_title")).toHaveValue("Keep me");
    expect(screen.getByLabelText("studio.field_body")).toHaveValue(
      "Important body",
    );
  });

  it("prevents publishing without both title and body", async () => {
    render(<BlogEditor />);
    const publish = screen.getByRole("button", { name: "studio.publish" });
    expect(publish).toBeDisabled();

    fireEvent.change(screen.getByLabelText("studio.field_title"), {
      target: { value: "Title only" },
    });
    expect(publish).toBeDisabled();
  });
});
