import { fetchWithTimeout, parseErrorResponse } from "./fetchWithTimeout";
import { ApiError } from "./apiClient";
import { PUBLIC_BLOG_LABEL } from "./articleDefaults";

/** GitHub caps a page at 100 items; requesting the max minimizes calls. */
const GITHUB_PAGE_SIZE = 100;
/** Follow at most this many pages, so a stray self-referential Link
 *  header cannot turn one list fetch into an unbounded loop. */
const GITHUB_MAX_PAGES = 10;

const NEXT_LINK = /<([^>]+)>;\s*rel="next"/;

/**
 * The URL of the next page from GitHub's `Link` response header, or null.
 * @param {string|null} linkHeader - The raw `Link` header value.
 * @returns {string|null}
 */
export function parseNextPageUrl(linkHeader) {
  const match = linkHeader?.match(NEXT_LINK);
  return match ? match[1] : null;
}

/**
 * Fetch every page of GitHub's issues list. GitHub answers one page per
 * call — 30 items unless `per_page` is set, 100 at most — and points at
 * the next page with a `Link` header; follow it until exhausted.
 * @param {string} url - The issues URL; query string allowed, no per_page.
 * @param {RequestInit} [options] - fetch options (headers, signal).
 * @param {number} [timeoutMs] - Deadline per page.
 * @returns {Promise<Object[]>} The issues from every fetched page.
 * @throws {ApiError} When any page responds non-OK.
 */
export async function fetchAllGitHubIssues(
  url,
  options = {},
  timeoutMs = 10000,
) {
  const separator = url.includes("?") ? "&" : "?";
  let next = `${url}${separator}per_page=${GITHUB_PAGE_SIZE}`;
  const issues = [];
  for (let page = 0; page < GITHUB_MAX_PAGES && next; page++) {
    const response = await fetchWithTimeout(next, options, timeoutMs);
    if (!response.ok) {
      throw new ApiError(await parseErrorResponse(response), response.status);
    }
    const batch = await response.json();
    if (!Array.isArray(batch)) break;
    issues.push(...batch);
    next = parseNextPageUrl(response.headers.get("Link"));
  }
  return issues;
}

/**
 * Load an initial public article index using the same label as the publisher.
 * Only metadata for explicitly published issues is serialized in the HTML.
 * @returns {Promise<Array|null>}
 */
export async function fetchPublicArticleIndex() {
  if (!process.env.GITHUB_REPO || !process.env.GITHUB_TOKEN) return null;

  const headers = {
    Authorization: `token ${process.env.GITHUB_TOKEN}`,
    "User-Agent": "huangjien-blog",
    Accept: "application/vnd.github+json",
  };

  try {
    const issues = await fetchAllGitHubIssues(
      `${process.env.GITHUB_REPO}/issues?labels=${PUBLIC_BLOG_LABEL}&state=open`,
      { headers },
      3000,
    );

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
        "labels.name": issue.labels.map((label) => label?.name).filter(Boolean),
        comments: issue.comments ?? 0,
      }));
  } catch (error) {
    console.error("article index fetch failed:", error?.message || error);
    return null;
  }
}
