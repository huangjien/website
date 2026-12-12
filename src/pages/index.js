import { useGithubContent } from "../lib/useGithubContent";
import { useTitle } from "ahooks";
import { useTranslation } from "react-i18next";
import { fetchPublicArticleIndex } from "../lib/githubIssues";
import { IssueList } from "../components/IssueList";

export async function getStaticProps() {
  try {
    return { props: { articleIndex: await fetchPublicArticleIndex() } };
  } catch {
    return { props: { articleIndex: null } };
  }
}

export default function Home({ articleIndex = null }) {
  // The home page renders issues only: the README is fetched by /about.
  const { tags, issues, error, refresh } = useGithubContent({
    withReadme: false,
    articleIndex,
    deferComments: true,
  });
  const { t } = useTranslation();
  useTitle(t("header.home"));
  return (
    <div className='hallmark-page'>
      <section className='hallmark-section'>
        <IssueList
          tags={tags}
          data={issues}
          loadingBodies={issues === articleIndex}
          bodyError={issues === articleIndex && error ? refresh : undefined}
          ComponentName={"Issue"}
          inTab='issue'
        />
      </section>
    </div>
  );
}
