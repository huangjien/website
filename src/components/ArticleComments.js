import { useRequest } from "ahooks";
import { useTranslation } from "react-i18next";
import { getIssues } from "../lib/Requests";
import { Comment } from "./Comment";

const loadInlineComments = async () => {
  const issues = JSON.parse(await getIssues(true));
  if (!Array.isArray(issues)) throw new Error("Comments unavailable");
  return issues;
};

/**
 * Resolve the existing public comment preview only when an article opens.
 * @param {{number?: number, inlineComments: Array}} props
 * @returns {JSX.Element|null}
 */
export function ArticleComments({ number, inlineComments }) {
  const { t } = useTranslation();
  const { data, loading } = useRequest(loadInlineComments, {
    ready: inlineComments.length === 0 && Number.isInteger(number),
    cacheKey: "inline-article-comments",
    staleTime: 60_000,
  });
  const comments = inlineComments.length
    ? inlineComments
    : data?.find((issue) => issue.number === number)?.__comments;

  if (loading) return <p>{t("global.loading")}</p>;
  return comments?.length ? <Comment list={comments} /> : null;
}
