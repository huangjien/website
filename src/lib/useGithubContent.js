import { useRequest, useLocalStorageState } from "ahooks";
import { useEffect, useState } from "react";
import { getIssues, getReadme, getValueByPath } from "./Requests";
import { useSettings } from "./useSettings";

export const useGithubContent = () => {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const { getSetting } = useSettings();
  const [about, setAbout] = useLocalStorageState("about");
  const [rawData, setRawData] = useState();
  const [issues, setIssues] = useLocalStorageState("issues");
  const [tags, setTags] = useState();

  useRequest(
    async () => {
      const [readme, issues] = await Promise.all([
        getReadme(),
        getIssues(true),
      ]);
      return { readme, issues };
    },
    {
      onSuccess: (result) => {
        setAbout(result.readme);
        setRawData(JSON.parse(result.issues));
      },
      staleTime: 1000 * 60 * 60,
    },
  );

  useEffect(() => {
    if (rawData) {
      const blog_labels = getSetting("blog.labels");
      const issueContent = getSetting("blog.content");
      const issueContentList = issueContent?.split(",");

      if (blog_labels && issueContent) {
        const list = blog_labels?.split(",");
        setTags(list);

        const labelSet = new Set(list);
        let finalResult = [];

        for (const issue of rawData) {
          const labels = issue["labels"];
          let labelArray = [];
          let allLabelNames = [];

          for (const label of labels) {
            if (label?.name) {
              allLabelNames.push(label.name);
            }
            if (labelSet.has(label["name"])) {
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
  }, [rawData, getSetting, setIssues]);

  return {
    tags,
    issues: mounted ? issues : undefined,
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
