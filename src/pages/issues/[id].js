import { useTranslation } from "react-i18next";
import { useTitle } from "ahooks";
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

  // The page heading already shows the title; drop a leading H1 that
  // duplicates it so the body does not render the title twice.
  const heading = new RegExp(
    "^\\s*#\\s+" +
      issue.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
      "\\s*\\n?",
  );
  const body = issue.body.replace(heading, "");

  return (
    <div className='hallmark-page'>
      <section className='hallmark-section'>
        <div className='lg:m-4'>
          <article
            className='rounded-2xl glass-card overflow-hidden m-4 px-6 py-5'
            aria-label={issue.title}
          >
            <div className='flex flex-wrap items-baseline gap-x-4 gap-y-2'>
              <h1 className='display font-medium text-2xl sm:text-3xl select-text text-foreground'>
                {issue.title}
              </h1>
              <span className='text-xs text-muted-foreground num-tabular tracking-tight'>
                {subtitleText}
              </span>
              {issue["labels.name"]?.length > 0 && (
                <div className='flex flex-wrap items-baseline gap-1.5'>
                  {issue["labels.name"].map((label) => (
                    <Badge key={label}>{label}</Badge>
                  ))}
                </div>
              )}
            </div>
            <div className='prose prose-stone dark:prose-invert max-w-none prose-headings:text-foreground prose-p:text-muted-foreground prose-a:text-primary prose-a:no-underline hover:prose-a:underline mt-6'>
              <MarkdownContent>{sanitizeMarkdown(body)}</MarkdownContent>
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
