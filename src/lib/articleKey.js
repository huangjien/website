/**
 * Build the stable key of an article.
 *
 * GitHub IDs are numeric. Prefix fallbacks to keep the existing ID anchors.
 * The key is used for the accordion value, for the open state in the list, and
 * for the anchor of the article. All three have to agree, so the key is built
 * in one place.
 * @param {Object} article - The article
 * @returns {string} - The article key
 */
export const getArticleKey = (article) => {
  if (article?.id != null && article.id !== "") return String(article.id);
  if (article?.number != null && article.number !== "")
    return `number:${article.number}`;
  return `title:${article?.title ?? ""}`;
};
