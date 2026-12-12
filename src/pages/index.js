import { useGithubContent } from "../lib/useGithubContent";
import { useTitle } from "ahooks";
import { useTranslation } from "react-i18next";
import { IssueList } from "../components/IssueList";

export default function Home() {
  // The home page renders issues only: the README is fetched by /about.
  const { tags, issues } = useGithubContent({ withReadme: false });
  const { t } = useTranslation();
  useTitle(t("header.home"));
  return (
    <div className='hallmark-page'>
      <section className='hallmark-section'>
        <IssueList
          tags={tags}
          data={issues}
          ComponentName={"Issue"}
          inTab='issue'
        />
      </section>
    </div>
  );
}
