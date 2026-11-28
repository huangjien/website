import { useSettings } from "../lib/useSettings";
import { NavigationBar } from "../components/NavigationBar";
import Breadcrumb from "../components/Breadcrumb";
import Button from "../components/ui/button";
import { useEffect, useState } from "react";
import { MdKeyboardArrowUp } from "react-icons/md";
import { useTranslation } from "react-i18next";
import Link from "next/link";
import { useRouter } from "next/router";
import { applyDesignStyleToDocument } from "../lib/ui-ux-pro-max";
import { siteConfig } from "../config/site";

const FOOTER_LABEL_KEYS = {
  "/": "header.home",
  "/settings": "header.settings",
  "/about": "header.about",
};

export default function RootLayout({ children }) {
  const { t } = useTranslation();
  const router = useRouter();
  const isErrorRoute =
    router.pathname === "/_error" ||
    router.pathname === "/auth/error" ||
    router.pathname.startsWith("/auth/error/");
  const appVersion = process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0";
  const [showScrollButton, setShowScrollButton] = useState(false);
  const { currentStyle } = useSettings();

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      setShowScrollButton(scrollY > 100);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    applyDesignStyleToDocument(document, currentStyle);
  }, [currentStyle]);

  return (
    <div className='min-h-screen flex flex-col grain'>
      <a href='#main' className='skip-link'>
        {t("layout.skip_to_content", { defaultValue: "Skip to content" })}
      </a>
      {!isErrorRoute && <NavigationBar />}
      <div className='flex-1 container-prose py-6'>
        <Breadcrumb />
        <main id='main'>{children}</main>
      </div>
      {showScrollButton && (
        <Button
          variant='default'
          size='icon'
          className='fixed bottom-8 right-8 z-50 shadow-[0_8px_24px_-8px_hsl(var(--primary)/0.5)] rounded-full animate-slide-up hover:-translate-y-1 hover:brightness-110 transition-all duration-normal ease-out'
          onClick={scrollToTop}
          aria-label={t("layout.scroll_to_top", {
            defaultValue: "Scroll to top",
          })}
          title={t("layout.scroll_to_top", { defaultValue: "Scroll to top" })}
        >
          <MdKeyboardArrowUp />
        </Button>
      )}
      <footer
        role='contentinfo'
        className='border-t border-border/60 mt-8 py-6 text-sm text-muted-foreground'
      >
        <div className='container-prose flex flex-wrap items-center justify-between gap-x-5 gap-y-2'>
          <nav
            aria-label={t("layout.footer_nav", { defaultValue: "Footer" })}
            className='flex flex-wrap items-center gap-x-4 gap-y-2'
          >
            {siteConfig.navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className='hover:text-foreground transition-colors duration-normal ease-out'
              >
                {t(FOOTER_LABEL_KEYS[item.href] ?? item.label)}
              </Link>
            ))}
          </nav>
          <p className='text-xs text-muted-foreground/80 num-tabular whitespace-nowrap sm:mr-14'>
            © {new Date().getFullYear()} {siteConfig.name} ·{" "}
            {t("layout.version", { defaultValue: "Version" })} {appVersion}
          </p>
        </div>
      </footer>
    </div>
  );
}
