import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BiArrowBack, BiChevronRight } from "react-icons/bi";
import { useTranslation } from "react-i18next";

export const Breadcrumb = () => {
  const pathname = usePathname();
  const { t } = useTranslation();

  // usePathname() is null while prerendering dynamic routes.
  const segments = (pathname || "").split("/").filter(Boolean);

  const breadcrumbItems = [
    { href: "/", label: t("header.home") },
    ...segments.map((segment, index) => {
      const href = `/${segments.slice(0, index + 1).join("/")}`;
      let label = segment;

      if (segment === "admin") label = t("header.admin");
      if (segment === "settings") label = t("header.settings");
      if (segment === "about") label = t("header.about");

      return { href, label };
    }),
  ];

  const isIssuePage = segments[0] === "issues" && segments.length > 1;

  return (
    <nav
      aria-label={t("breadcrumb.breadcrumb", { defaultValue: "Breadcrumb" })}
      className='flex items-center gap-2 text-sm text-muted-foreground mb-4'
    >
      {breadcrumbItems.map((item, index) => (
        <React.Fragment key={item.href}>
          {index > 0 && (
            <BiChevronRight
              size='0.8em'
              className='text-muted-foreground/60'
              aria-hidden='true'
            />
          )}
          <Link
            href={item.href}
            className={
              index === breadcrumbItems.length - 1
                ? "text-foreground font-medium"
                : "hover:text-foreground transition-colors"
            }
            aria-current={
              index === breadcrumbItems.length - 1 ? "page" : undefined
            }
          >
            {item.label}
          </Link>
        </React.Fragment>
      ))}
      {isIssuePage && (
        <Link
          href='/'
          className='ml-auto inline-flex items-center gap-1 hover:text-foreground transition-colors'
          aria-label={t("navigation.back_to_list", {
            defaultValue: "Back to list",
          })}
          title={t("navigation.back_to_list", {
            defaultValue: "Back to list",
          })}
        >
          <BiArrowBack size='1em' aria-hidden='true' />
          {t("navigation.back_to_list", { defaultValue: "Back to list" })}
        </Link>
      )}
    </nav>
  );
};

export default Breadcrumb;
