import { useRequest, useLocalStorageState } from "ahooks";
import { useEffect, useState } from "react";
import { getIssues, getReadme, getValueByPath } from "./Requests";
import { DEFAULT_ARTICLE_FIELDS, PUBLIC_BLOG_LABEL } from "./articleDefaults";
import { useSettings } from "./useSettings";

/**
 * Load the GitHub-backed content of the site.
 *
 * The README and the issue list live in two different upstreams, so each
 * page asks for the one it needs: the home page only renders issues, the
 * about page only renders the README. Fetching both on every page put a
 * GitHub round trip (and, for issues, the per-issue comment fan-out) in
 * front of the content each page actually shows.
 *
 * @param {Object} [options] - Which upstreams to load.
 * @param {boolean} [options.withReadme] - Fetch the README. Default true.
 * @param {boolean} [options.withIssues] - Fetch the issue list. Default true.
 * @returns {{tags: string[]|undefined, issues: Array|undefined, about: string|undefined}} The loaded content.
 */
export const useGithubContent = ({
  withReadme = true,
  withIssues = true,
  articleIndex = null,
  deferComments = false,
} = {}) => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const { getSetting } = useSettings();
  const blogLabels =
    getSetting("blog.labels") ??
    (deferComments ? PUBLIC_BLOG_LABEL : undefined);
  const issueContent =
    getSetting("blog.content") ??
    (deferComments ? DEFAULT_ARTICLE_FIELDS : undefined);
  const [about, setAbout] = useLocalStorageState("about");
  const [rawData, setRawData] = useState();
  const [issues, setIssues] = useLocalStorageState("issues");
  const [tags, setTags] = useState();

  const { error, refresh } = useRequest(
    async () => {
      const [readme, issues] = await Promise.all([
        withReadme ? getReadme() : Promise.resolve(undefined),
        withIssues ? getIssues(!deferComments) : Promise.resolve(undefined),
      ]);
      const articles = issues === undefined ? undefined : JSON.parse(issues);
      if (articles !== undefined && !Array.isArray(articles)) {
        throw new Error("Article list unavailable");
      }
      return { readme, articles };
    },
    {
      onSuccess: (result) => {
        if (result.readme !== undefined) {
          setAbout(result.readme);
        }
        if (result.articles !== undefined) setRawData(result.articles);
      },
      staleTime: 1000 * 60 * 60,
    },
  );

  useEffect(() => {
    if (rawData) {
      const issueContentList = issueContent?.split(",");

      if (blogLabels && issueContent) {
        const list = blogLabels?.split(",");
        setTags(list);

        const labelSet = new Set(list);
        let finalResult = [];

        for (const issue of rawData) {
          if (deferComments && issue.pull_request) continue;
          const labels = issue.labels ?? [];
          let labelArray = [];
          let allLabelNames = [];

          for (const label of labels) {
            if (label?.name) {
              allLabelNames.push(label.name);
            }
            if (labelSet.has(label?.name)) {
              labelArray.push(label.name);
            }
          }

          if (labelArray.length > 0) {
            const content = extractContentAccordingContentList(
              issueContentList,
              issue,
            );
            // Show every label the issue carries, not only the ones that
            // matched the blog.labels setting.
            content["labels.name"] = allLabelNames;
            if (deferComments) {
              content.number = issue.number;
              content.comments = issue.comments ?? 0;
            }
            if (
              Array.isArray(issue.__comments) &&
              issue.__comments.length > 0
            ) {
              content.commentsData = issue.__comments;
            }
            finalResult.push(content);
          }
        }
        setIssues(finalResult);
      }
    }
  }, [rawData, blogLabels, issueContent, deferComments, setIssues]);

  return {
    tags,
    error,
    refresh,
    issues: mounted
      ? (issues ?? articleIndex ?? undefined)
      : (articleIndex ?? undefined),
    about: mounted ? about : undefined,
  };
};

// extract a new subset from the content, according content list, then add a html field according body
export function extractContentAccordingContentList(
  contentList,
  originalContent,
) {
  let content = {};
  contentList.forEach((key) => {
    content[key] = getValueByPath(originalContent, key);
  });
  return content;
}
