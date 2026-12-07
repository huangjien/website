import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MobileMenu } from "../MobileMenu";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key) => {
      const translations = {
        "header.home": "Home",
        "header.admin": "Admin",
        "header.about": "About",
        "mobile_menu.toggle_menu": "Toggle menu",
        "global.menu": "Menu",
        "mobile_menu.mobile_navigation_menu": "Mobile navigation menu",
      };
      return translations[key] || key;
    },
  }),
}));

describe("MobileMenu Component", () => {
  it("renders menu button on mobile viewport", () => {
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );
    const menuButton = screen.getByRole("button", { name: /menu/i });
    expect(menuButton).toBeInTheDocument();
  });

  it("has lg:hidden class for responsive display", () => {
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );
    const menuButton = screen.getByRole("button", { name: /menu/i });
    expect(menuButton).toBeInTheDocument();
    expect(menuButton.parentElement).toHaveClass("lg:hidden");
  });

  it("opens menu when button is clicked", async () => {
    const user = userEvent.setup();
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );

    const menuButton = screen.getByRole("button", { name: /menu/i });
    await user.click(menuButton);

    await waitFor(() => {
      const homeLink = screen.getByRole("menuitem", { name: /home/i });
      expect(homeLink).toBeInTheDocument();
    });
  });

  it("displays all navigation links when open", async () => {
    const user = userEvent.setup();
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );

    const menuButton = screen.getByRole("button", { name: /menu/i });
    await user.click(menuButton);

    await waitFor(() => {
      expect(
        screen.getByRole("menuitem", { name: /home/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("menuitem", { name: /admin/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("menuitem", { name: /about/i }),
      ).toBeInTheDocument();
    });
  });

  it("closes menu when clicking outside", async () => {
    const user = userEvent.setup();
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );

    const menuButton = screen.getByRole("button", { name: /menu/i });
    await user.click(menuButton);

    await waitFor(() => {
      expect(
        screen.getByRole("menuitem", { name: /home/i }),
      ).toBeInTheDocument();
    });

    await user.click(document.body);

    await waitFor(
      () => {
        expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
      },
      { timeout: 3000 },
    );
  });

  it("has proper ARIA labels", () => {
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );

    const menuButton = screen.getByRole("button", { name: /toggle menu/i });
    expect(menuButton).toHaveAttribute("aria-label");
  });

  it("closes menu when selecting a menu item", async () => {
    const user = userEvent.setup();
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );

    const menuButton = screen.getByRole("button", { name: /menu/i });
    await user.click(menuButton);

    await waitFor(() => {
      const homeLink = screen.getByRole("menuitem", { name: /home/i });
      expect(homeLink).toBeInTheDocument();
    });

    const homeLink = screen.getByRole("menuitem", { name: /home/i });
    await user.click(homeLink);

    await waitFor(() => {
      expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
    });
  });

  it("changes button icon when menu is open", async () => {
    const user = userEvent.setup();
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );

    const menuButton = screen.getByRole("button", { name: /menu/i });

    await user.click(menuButton);

    await waitFor(() => {
      const updatedIcon = menuButton.querySelector("svg");
      expect(updatedIcon).toBeInTheDocument();
    });
  });

  it("has proper accessibility attributes on menu items", async () => {
    const user = userEvent.setup();
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );

    const menuButton = screen.getByRole("button", { name: /menu/i });
    await user.click(menuButton);

    await waitFor(() => {
      // With a wired Radix Trigger, the menu is labelled by the trigger
      // (aria-labelledby) — its accessible name is the trigger's name.
      const menu = screen.getByRole("menu", { name: /toggle menu/i });
      expect(menu).toBeInTheDocument();
    });
  });

  it("wires the button as the dropdown trigger so the menu anchors to it", async () => {
    const user = userEvent.setup();
    render(
      <div style={{ width: "300px" }}>
        <MobileMenu />
      </div>,
    );

    const menuButton = screen.getByRole("button", { name: /toggle menu/i });
    // Radix Trigger attributes — without them the popper has no anchor and
    // renders the menu offscreen.
    expect(menuButton).toHaveAttribute("aria-haspopup", "menu");
    expect(menuButton).toHaveAttribute("aria-expanded", "false");

    await user.click(menuButton);
    await waitFor(() => {
      expect(menuButton).toHaveAttribute("aria-expanded", "true");
    });
  });
});
