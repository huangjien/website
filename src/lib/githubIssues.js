import { fetchWithTimeout } from "./fetchWithTimeout";
import { PUBLIC_BLOG_LABEL } from "./articleDefaults";

/**
 * Load an initial public article index using the same label as the publisher.
 * Only metadata for explicitly published issues is serialized in the HTML.
 * @returns {Promise<Array|null>}
 */
export async function fetchPublicArticleIndex() {
  if (!process.env.GITHUB_REPO || !process.env.GITHUB_TOKEN) return null;

  return fetchWithTimeout(
    `${process.env.GITHUB_REPO}/issues?labels=${PUBLIC_BLOG_LABEL}&state=open`,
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
      const issues = await response.json();
      if (!Array.isArray(issues)) return null;

      return issues
        .filter(
          (issue) =>
            !issue.pull_request &&
            Array.isArray(issue.labels) &&
            issue.labels.some((label) => label?.name === PUBLIC_BLOG_LABEL),
        )
        .map((issue) => ({
          id: issue.id ?? null,
          number: issue.number ?? null,
          title: issue.title ?? "",
          created_at: issue.created_at ?? "",
          updated_at: issue.updated_at ?? "",
          "labels.name": issue.labels
            .map((label) => label?.name)
            .filter(Boolean),
          comments: issue.comments ?? 0,
        }));
    },
  );
}
