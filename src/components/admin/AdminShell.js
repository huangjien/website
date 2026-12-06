"use client";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useTitle } from "ahooks";
import { signIn, useSession } from "next-auth/react";
import { BiCog, BiListUl, BiFolder, BiImage, BiKey } from "react-icons/bi";
import Button from "../ui/button";
import { cn } from "../../lib/cn";

export const ADMIN_TABS = [
  { id: "settings", icon: BiCog, labelKey: "admin.tabs.settings" },
  { id: "backlog", icon: BiListUl, labelKey: "admin.tabs.backlog" },
  { id: "projects", icon: BiFolder, labelKey: "admin.tabs.projects" },
  { id: "assets", icon: BiImage, labelKey: "admin.tabs.assets" },
  { id: "tokens", icon: BiKey, labelKey: "admin.tabs.tokens" },
];

/**
 * Shared admin hub chrome: session guard, hallmark header and the tab bar.
 * Each tab is a real route (`/admin/<id>`); navigation happens through
 * links so deep links and middle-click work.
 * @param {Object} props
 * @param {string} props.tab - Active tab id (the `[tab]` route segment).
 * @param {JSX.Element} props.children - Active tab content.
 * @returns {JSX.Element} The rendered admin shell.
 */
export const AdminShell = ({ tab, children }) => {
  const { data: session, status } = useSession();
  const { t } = useTranslation();
  useTitle(t("header.admin"));

  if (status === "loading") {
    return (
      <div className='p-6 text-center text-sm text-muted-foreground'>
        {t("global.loading", { defaultValue: "Loading..." })}
      </div>
    );
  }
  if (status !== "authenticated" || !session?.user) {
    return (
      <div className='min-h-max text-lg p-6 text-center'>
        <p className='mb-4'>
          {t("global.unauthorized", {
            defaultValue: "Please login to access Settings.",
          })}
        </p>
        <Button variant='secondary' onClick={() => signIn()}>
          {t("header.login") || "Login"}
        </Button>
      </div>
    );
  }

  return (
    <div className='hallmark-page hallmark-workbench'>
      <div className='hallmark-app-header-wrap'>
        <p className='hallmark-app-header'>{t("header.admin")} ·</p>
      </div>
      <nav
        data-testid='admin-tabs'
        aria-label={t("header.admin")}
        className='flex justify-center m-2'
      >
        <div className='inline-flex max-w-full overflow-x-auto items-center gap-1 rounded-lg bg-muted p-1 text-muted-foreground shadow-xs'>
          {ADMIN_TABS.map(({ id, icon: Icon, labelKey }) => {
            const active = id === tab;
            return (
              <Link
                key={id}
                href={`/admin/${id}`}
                data-testid={`admin-tab-${id}`}
                aria-current={active ? "page" : undefined}
                data-state={active ? "active" : "inactive"}
                className={cn(
                  "inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ring-offset-background",
                  "transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
                  "hover:bg-accent/40 hover:text-accent-foreground",
                  "data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm",
                )}
              >
                <Icon size='1.1em' className='mr-1' aria-hidden='true' />
                {t(labelKey)}
              </Link>
            );
          })}
        </div>
      </nav>
      {children}
    </div>
  );
};
