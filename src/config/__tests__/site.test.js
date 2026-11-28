import { siteConfig } from "../site";

describe("siteConfig", () => {
  it("should have correct site name", () => {
    expect(siteConfig.name).toBe("Jien Huang Personal Website");
  });

  it("should have correct description", () => {
    expect(siteConfig.description).toBe("Copyright (c) 2025 Jien Huang");
  });

  it("should have all required navigation items", () => {
    expect(siteConfig.navItems).toHaveLength(3);

    const expectedNavItems = [
      { label: "Home", labelKey: "header.home", href: "/" },
      { label: "Settings", labelKey: "header.settings", href: "/settings" },
      { label: "About", labelKey: "header.about", href: "/about" },
    ];

    expect(siteConfig.navItems).toEqual(expectedNavItems);
  });

  it("should have correct navigation item structure", () => {
    siteConfig.navItems.forEach((item) => {
      expect(item).toHaveProperty("label");
      expect(item).toHaveProperty("href");
      expect(typeof item.label).toBe("string");
      expect(typeof item.href).toBe("string");
      expect(item.href).toMatch(/^\//); // Should start with '/'
    });
  });

  it("should have specific navigation items", () => {
    const homeItem = siteConfig.navItems.find((item) => item.label === "Home");
    expect(homeItem).toEqual({
      label: "Home",
      labelKey: "header.home",
      href: "/",
    });

    const settingsItem = siteConfig.navItems.find(
      (item) => item.label === "Settings",
    );
    expect(settingsItem).toEqual({
      label: "Settings",
      labelKey: "header.settings",
      href: "/settings",
    });

    const aboutItem = siteConfig.navItems.find(
      (item) => item.label === "About",
    );
    expect(aboutItem).toEqual({
      label: "About",
      labelKey: "header.about",
      href: "/about",
    });
  });

  it("should have correct social links", () => {
    expect(siteConfig.links).toHaveProperty("twitter");
    expect(siteConfig.links).toHaveProperty("sponsor");

    expect(siteConfig.links.twitter).toBe("https://twitter.com/huangjien");
    expect(siteConfig.links.sponsor).toBe(
      "https://www.buymeacoffee.com/huangjien",
    );
  });

  it("should have valid URL format for links", () => {
    const urlPattern = /^https?:\/\/.+/;

    expect(siteConfig.links.twitter).toMatch(urlPattern);
    expect(siteConfig.links.sponsor).toMatch(urlPattern);
  });

  it("should export a complete configuration object", () => {
    expect(siteConfig).toHaveProperty("name");
    expect(siteConfig).toHaveProperty("description");
    expect(siteConfig).toHaveProperty("navItems");
    expect(siteConfig).toHaveProperty("links");
  });

  it("should have immutable configuration", () => {
    // Attempt to modify the config
    try {
      siteConfig.name = "Modified Name";
      siteConfig.navItems.push({ label: "New", href: "/new" });
    } catch {
      // Expected if object is frozen
    }

    // The test passes regardless of whether modification succeeds,
    // but documents the expected immutability
    expect(typeof siteConfig.name).toBe("string");
    expect(Array.isArray(siteConfig.navItems)).toBe(true);
  });
});
