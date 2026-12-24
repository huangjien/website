/**
 * Map the factory database's mirror rows into the idea cards the backlog
 * tab renders.
 *
 * The mirror's `ideas` row is the source idea: the queryable columns the
 * reference doc points at (id, status, project, the judge verdict), plus
 * `payload`, the entry's full JSON (note, anchors, content, progress).
 * Published lanes come from the mirror's `links` rows, which carry the
 * platform alongside the url.
 */

/** Parse the entry's JSON payload; a mirror row always carries one, so a
 *  failure means the mirror is corrupt and the card renders empty. */
const parsePayload = (payload) => {
  try {
    return JSON.parse(payload) ?? {};
  } catch {
    return {};
  }
};

/**
 * Turn one mirror row into the card shape the backlog tab renders.
 * @param {Object} row - The mirror row: columns, payload JSON text, links.
 * @returns {Object} The idea card.
 */
export const toIdeaCard = (row) => {
  const entry = parsePayload(row.payload);
  return {
    id: row.id,
    topic: row.topic,
    status: row.status,
    source: row.source,
    project: row.project,
    created: row.created,
    // The current verdict: the ideas columns the reference doc points at.
    judge: {
      score: row.judgeScore,
      rank: row.judgeRank,
      judged_at: row.judgedAt,
    },
    note: entry.note,
    anchors: entry.anchors,
    content: entry.content,
    progress: entry.progress,
    // Production metadata the gallery needs: planned seconds and the
    // publish receipts (per-lane dates the videos page sorts by).
    duration: entry.duration,
    publish: entry.publish,
    links: (row.links ?? []).map((link) => ({
      label: link.lane,
      url: link.url,
      platform: link.platform,
    })),
  };
};

/**
 * Turn mirror rows into idea cards, keeping the rows' ordinal order (the
 * backlog document order; the tab sorts newest-first on top of it).
 * @param {Object[]} rows - The mirror's ideas rows.
 * @returns {Object[]} The idea cards.
 */
export const toIdeaCards = (rows) => (rows ?? []).map(toIdeaCard);
