import Link from "next/link";
import { useTranslation } from "react-i18next";
import { useTitle } from "ahooks";
import { BiArrowBack } from "react-icons/bi";
import dynamic from "next/dynamic";
import Badge from "@/components/ui/badge";
import EmptyState from "@/components/EmptyState";
import { sanitizeMarkdown } from "@/lib/markdown-utils";
import { PUBLIC_BLOG_LABEL } from "@/lib/articleDefaults";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

const MarkdownContent = dynamic(() =>
  import("@/components/MarkdownContent").then(
    (module) => module.MarkdownContent,
  ),
);
const ArticleComments = dynamic(() =>
  import("@/components/ArticleComments").then(
    (module) => module.ArticleComments,
  ),
);

/**
 * Fetch a single public issue from GitHub. Only issues labeled as published
 * are served, mirroring the list on the home page.
 * @param {string|number} number - The issue number.
 * @returns {Promise<Object|null>} The issue fields, or null when unavailable.
 */
async function fetchPublicIssue(number) {
  if (!process.env.GITHUB_REPO || !process.env.GITHUB_TOKEN) return null;

  return fetchWithTimeout(
    `${process.env.GITHUB_REPO}/issues/${number}`,
    {
      headers: {
        Authorization: `token ${process.env.GITHUB_TOKEN}`,
        "User-Agent": "huangjien-blog",
        Accept: "application/vnd.github+json",
      },
    },
    3000,
    async (response) => {
      if (!response.ok) return null;
      const issue = await response.json();
      if (
        !issue ||
        issue.pull_request ||
        !Array.isArray(issue.labels) ||
        !issue.labels.some((label) => label?.name === PUBLIC_BLOG_LABEL)
      ) {
        return null;
      }
      return {
        id: issue.id ?? null,
        number: issue.number ?? null,
        title: issue.title ?? "",
        created_at: issue.created_at ?? "",
        updated_at: issue.updated_at ?? "",
        body: issue.body ?? "",
        "labels.name": issue.labels.map((label) => label?.name).filter(Boolean),
        comments: issue.comments ?? 0,
      };
    },
  );
}

export async function getServerSideProps({ params }) {
  const number = Number.parseInt(params?.id, 10);
  if (!Number.isFinite(number) || number <= 0) {
    return { notFound: true };
  }
  try {
    const issue = await fetchPublicIssue(number);
    if (!issue) return { notFound: true };
    return { props: { issue } };
  } catch {
    return { notFound: true };
  }
}

/**
 * Renders a single issue on its own page.
 * @param {Object} issue - The issue data fetched server-side.
 * @returns {JSX.Element} The rendered issue page.
 */
export default function IssuePage({ issue }) {
  const { t } = useTranslation();
  useTitle(issue?.title || t("issue.title"));

  if (!issue) {
    return (
      <div className='hallmark-page'>
        <section className='hallmark-section'>
          <EmptyState message={t("issue.empty")} />
        </section>
      </div>
    );
  }

  const subtitleText =
    (issue.created_at === issue.updated_at
      ? ""
      : t("issue.last_update") + ": " + issue.updated_at.toString()) +
    " " +
    t("issue.created") +
    ": " +
    issue.created_at.toString();

  return (
    <div className='hallmark-page'>
      <section className='hallmark-section'>
        <div className='lg:m-4'>
          <div className='px-4 sm:px-6 lg:px-8 pt-4'>
            <Link
              href='/'
              aria-label={t("navigation.back_to_list", {
                defaultValue: "Back to list",
              })}
              title={t("navigation.back_to_list", {
                defaultValue: "Back to list",
              })}
              className='inline-flex items-center gap-1.5 text-small text-muted-foreground hover:text-foreground transition-colors'
            >
              <BiArrowBack size={16} aria-hidden='true' />
              {t("navigation.back_to_list", {
                defaultValue: "Back to list",
              })}
            </Link>
          </div>
          <article
            className='rounded-2xl glass-card overflow-hidden m-4 px-6 py-5'
            aria-label={issue.title}
          >
            <h1 className='display font-medium text-2xl sm:text-3xl select-text text-foreground'>
              {issue.title}
            </h1>
            <span className='text-xs text-muted-foreground mt-1.5 block num-tabular tracking-tight'>
              {subtitleText}
            </span>
            {issue["labels.name"]?.length > 0 && (
              <div className='flex flex-wrap gap-1.5 mt-3'>
                {issue["labels.name"].map((label) => (
                  <Badge key={label}>{label}</Badge>
                ))}
              </div>
            )}
            <div className='prose prose-stone dark:prose-invert max-w-none prose-headings:text-foreground prose-p:text-muted-foreground prose-a:text-primary prose-a:no-underline hover:prose-a:underline mt-6'>
              <MarkdownContent>{sanitizeMarkdown(issue.body)}</MarkdownContent>
            </div>
            {issue.comments > 0 && (
              <div className='mt-6'>
                <ArticleComments number={issue.number} inlineComments={[]} />
              </div>
            )}
          </article>
        </div>
      </section>
    </div>
  );
}
