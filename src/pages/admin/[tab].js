"use client";
import { useRouter } from "next/router";
import Error from "next/error";
import { AdminShell } from "../../components/admin/AdminShell";
import SettingsTab from "../../components/admin/SettingsTab";
import BacklogTab from "../../components/admin/BacklogTab";
import ProjectsTab from "../../components/admin/ProjectsTab";
import AssetsTab from "../../components/admin/AssetsTab";
import TokensTab from "../../components/admin/TokensTab";
import CorpusTab from "../../components/admin/CorpusTab";

const TAB_COMPONENTS = {
  settings: SettingsTab,
  backlog: BacklogTab,
  projects: ProjectsTab,
  assets: AssetsTab,
  tokens: TokensTab,
  corpus: CorpusTab,
};

/**
 * Admin hub page: `/admin/<tab>` renders the whitelisted tab inside the
 * shared shell; any other segment renders 404.
 * @returns {JSX.Element} The rendered admin page.
 */
export default function AdminPage() {
  const router = useRouter();

  if (!router.isReady) {
    return null;
  }

  const tab = router.query.tab;
  const TabComponent = TAB_COMPONENTS[tab];

  if (!TabComponent) {
    return <Error statusCode={404} />;
  }

  return (
    <AdminShell tab={tab}>
      <TabComponent />
    </AdminShell>
  );
}
