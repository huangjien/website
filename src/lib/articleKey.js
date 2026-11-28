/**
 * Build the stable key of an article.
 *
 * The key is used for the accordion value, for the open state in the list, and
 * for the anchor of the article. All three have to agree, so the key is built
 * in one place.
 * @param {Object} article - The article
 * @returns {string} - The article key
 */
export const getArticleKey = (article) =>
  String(article?.id ?? article?.number ?? article?.title ?? "");
