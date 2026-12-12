import { useTitle } from "ahooks";
import { useTranslation } from "react-i18next";
import { useGithubContent } from "../lib/useGithubContent";
import { MarkdownContent } from "../components/MarkdownContent";
import { fetchReadme } from "../lib/readme";

/**
 * Prerender the README at build time so the page ships its prose inside the
 * HTML: the content paints with the first frame instead of after a client
 * fetch, and the page no longer shifts when the prose arrives.
 *
 * A build-time fetch failure is not fatal: the page falls back to the
 * client-side fetch and behaves like it did before.
 *
 * @returns {Promise<{props: {about: string|null}}>} The page props.
 */
export const getStaticProps = async () => {
  try {
    const response = await fetchReadme();
    if (!response.ok) {
      return { props: { about: null } };
    }
    return { props: { about: await response.text() } };
  } catch {
    return { props: { about: null } };
  }
};

export default function About({ about: prerendered = null }) {
  const { about: fetched } = useGithubContent({
    withIssues: false,
    withReadme: !prerendered,
  });
  const about = prerendered ?? fetched;
  const { t } = useTranslation();
  useTitle(t("header.about"));

  /**
   * Renders the content of the 'about' variable obtained from the 'useGithubContent' hook.
   * The content is displayed using the 'Markdown' component with the 'remark-gfm' and 'rehype-raw' plugins.
   *
   * @returns {JSX.Element} The rendered content of the 'about' variable.
   */
  return (
    <div className='hallmark-page'>
      <article className='hallmark-prose'>
        <MarkdownContent>{about}</MarkdownContent>
      </article>
    </div>
  );
}
