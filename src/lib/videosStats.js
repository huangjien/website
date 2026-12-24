import { parseYouTubeVideoId } from "./youtube";

/**
 * Pure aggregation for the /videos page, fed by two sources:
 *   - channel-analytics/1 snapshot rows (see assets/analytics on data-api)
 *   - the factory/ideas mirror (see factoryIdeas; the backlog document
 *     itself is the open queue only and is no longer read here)
 *
 * `views` are cumulative per upload; weekly deltas need two snapshots.
 * Rows are per upload: one video can appear several times (landscape,
 * Shorts, language versions) and stays separate — only #Shorts rows are
 * grouped into their own ranking.
 */

export const PLATFORM_KEYS = ["youtube", "bilibili", "wechat"];

const DAY_MS = 86400000;
const SHORTS_PATTERN = /#Shorts/i;
/** views/day only counts uploads live for at least this many days. */
const MIN_AGE_DAYS = 3;

const numberOr = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** Parse the timestamps the factory writes ("2026-12-08 19:35:20+00:00",
 *  ISO instants, bare dates) into epoch ms; NaN when unparsable. */
export function toMs(value) {
  if (typeof value !== "string" || !value.trim()) return Number.NaN;
  const normalized = value.includes(" ") ? value.replace(" ", "T") : value;
  return Date.parse(normalized);
}

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Total cumulative views across rows.
 * @param {Array} rows - Snapshot rows
 * @returns {number} The view total
 */
export function sumViews(rows) {
  return (rows ?? []).reduce((sum, row) => sum + numberOr(row.views), 0);
}

/**
 * Per-platform KPIs for one snapshot.
 * @param {Array} rows - Snapshot rows
 * @returns {Array<{key: string, views: number, videos: number,
 *   engagementPct: number|null, retentionPct: number|null}>}
 */
export function platformStats(rows) {
  const list = rows ?? [];
  return PLATFORM_KEYS.map((key) => {
    const platformRows = list.filter((row) => row.platform === key);
    const views = sumViews(platformRows);
    const interactions = platformRows.reduce(
      (sum, row) => sum + numberOr(row.likes) + numberOr(row.comments),
      0,
    );
    // Completion rate only exists on YouTube; weight by views so a 0-view
    // upload cannot drag the average.
    let weight = 0;
    let weighted = 0;
    if (key === "youtube") {
      for (const row of platformRows) {
        const rowViews = numberOr(row.views);
        const retention = Number(row.retentionPct);
        if (rowViews > 0 && Number.isFinite(retention)) {
          weight += rowViews;
          weighted += retention * rowViews;
        }
      }
    }
    return {
      key,
      views,
      videos: platformRows.length,
      engagementPct: views > 0 ? round1((interactions / views) * 100) : null,
      retentionPct: weight > 0 ? round1(weighted / weight) : null,
    };
  });
}

const toTopRow = (row, nowMs) => {
  const ageDays = Math.floor((nowMs - toMs(row.publishedAt)) / DAY_MS);
  if (!Number.isFinite(ageDays) || ageDays < MIN_AGE_DAYS) return null;
  const views = numberOr(row.views);
  return {
    id: row.id,
    title: row.title,
    platform: row.platform,
    views,
    ageDays,
    viewsPerDay: round1(views / ageDays),
  };
};

const byViewsPerDay = (a, b) =>
  b.viewsPerDay - a.viewsPerDay ||
  b.views - a.views ||
  String(a.title).localeCompare(String(b.title));

/**
 * Top uploads by views/day; #Shorts rows rank separately.
 * @param {Array} rows - Snapshot rows of one snapshot
 * @param {Object} options
 * @param {number} options.nowMs - Reference instant (the snapshot's generatedAt)
 * @param {number} [options.limit=10]
 * @returns {{longform: Array, shorts: Array}}
 */
export function topVideos(rows, { nowMs, limit = 10 } = {}) {
  const list = rows ?? [];
  const pick = (includeShorts) =>
    list
      .filter((row) => SHORTS_PATTERN.test(row.title ?? "") === includeShorts)
      .map((row) => toTopRow(row, nowMs))
      .filter(Boolean)
      .sort(byViewsPerDay)
      .slice(0, limit);
  return { longform: pick(false), shorts: pick(true) };
}

/**
 * Weekly view growth per platform: current snapshot minus the previous one.
 * @param {Array} currentRows - Latest snapshot rows
 * @param {Array|undefined} prevRows - Previous snapshot rows
 * @returns {Array<{key: string, views: number}>|null} Null when no previous
 *   snapshot is available.
 */
export function weeklyDelta(currentRows, prevRows) {
  if (!Array.isArray(prevRows)) return null;
  const prev = new Map(
    PLATFORM_KEYS.map((key) => [
      key,
      sumViews(prevRows.filter((r) => r.platform === key)),
    ]),
  );
  return PLATFORM_KEYS.map((key) => ({
    key,
    views:
      sumViews((currentRows ?? []).filter((r) => r.platform === key)) -
      prev.get(key),
  }));
}

const LANE_PLATFORMS = [
  ["yt", "youtube"],
  ["bili", "bilibili"],
  ["wechat", "wechat"],
];

function lanePlatform(lane) {
  const hit = LANE_PLATFORMS.find(([prefix]) => lane.startsWith(prefix));
  return hit ? hit[1] : "other";
}

/** Latest "publish-*" progress receipt or publish timestamp, as epoch ms. */
function publishedMs(entry) {
  const candidates = [];
  for (const [lane, value] of Object.entries(entry.progress ?? {})) {
    if (lane.startsWith("publish-")) candidates.push(toMs(value));
  }
  for (const receipt of Object.values(entry.publish ?? {})) {
    candidates.push(toMs(receipt?.publishedAt));
  }
  candidates.push(toMs(entry.created));
  const valid = candidates.filter((ms) => Number.isFinite(ms));
  return valid.length ? Math.max(...valid) : Number.NaN;
}

function extractVideoIds(links) {
  const ids = new Set();
  for (const link of links ?? []) {
    if (!link.url || typeof link.url !== "string") continue;
    const yt = parseYouTubeVideoId(link.url);
    if (yt) ids.add(yt);
    const bili = link.url.match(/BV[a-zA-Z0-9]+/i)?.[0];
    if (bili) ids.add(bili);
    const sph = link.url.match(/\/sph\/([a-zA-Z0-9_-]+)/)?.[1];
    if (sph) ids.add(sph);
  }
  return ids;
}

function resolveCategory(idea) {
  if (typeof idea?.category === "string" && idea.category.trim()) {
    return idea.category.trim();
  }
  if (typeof idea?.project === "string" && idea.project.trim()) {
    return idea.project.trim();
  }
  if (Array.isArray(idea?.anchors) && idea.anchors.length > 0) {
    const hit = idea.anchors.find((a) => typeof a === "string" && a.trim());
    if (hit) return hit.trim();
  }
  if (Array.isArray(idea?.topics) && idea.topics.length > 0) {
    const hit = idea.topics.find((t) => typeof t === "string" && t.trim());
    if (hit) return hit.trim();
  }
  if (idea?.publish && typeof idea.publish === "object") {
    for (const receipt of Object.values(idea.publish)) {
      if (Array.isArray(receipt?.topics) && receipt.topics.length > 0) {
        const hit = receipt.topics.find(
          (t) => typeof t === "string" && t.trim(),
        );
        if (hit) return hit.trim();
      }
    }
  }
  if (Array.isArray(idea?.tags) && idea.tags.length > 0) {
    const hit = idea.tags.find((t) => typeof t === "string" && t.trim());
    if (hit) return hit.trim();
  }
  return null;
}

function matchRowsForIdea(idea, links, rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const videoIds = extractVideoIds(links);
  const matched = [];
  for (const row of rows) {
    if (!row) continue;
    const rowId = String(row.id ?? "").trim();
    const isIdMatch =
      (rowId && videoIds.has(rowId)) ||
      (rowId && rowId === idea.id) ||
      (row.ideaId && row.ideaId === idea.id) ||
      (row.idea_id && row.idea_id === idea.id) ||
      (rowId && links.some((l) => l.url && l.url.includes(rowId)));
    if (isIdMatch) {
      matched.push(row);
      continue;
    }
    if (
      row.title &&
      idea.topic &&
      (row.title === idea.topic ||
        (idea.topic.length >= 6 && row.title.includes(idea.topic.slice(0, 10))))
    ) {
      matched.push(row);
    }
  }
  return matched;
}

/** Sort keys the gallery toolbar offers. */
export const GALLERY_SORTS = [
  "newest",
  "oldest",
  "mostViews",
  "mostInteractions",
  "longest",
  "shortest",
  "titleAz",
];

const durationForSort = (card, missing) =>
  Number.isFinite(card.durationSec) && card.durationSec > 0
    ? card.durationSec
    : missing;

/**
 * Sort gallery cards by one of the GALLERY_SORTS keys; unknown keys fall
 * back to newest. Ties break by id so the order is deterministic between
 * server and client.
 * @param {Array} cards - buildGallery() output
 * @param {string} sort - One of GALLERY_SORTS
 * @returns {Array} A sorted copy; the input array is not mutated.
 */
export function sortGallery(cards, sort = "newest") {
  const list = [...(cards ?? [])];
  const byId = (a, b) => String(a.id).localeCompare(String(b.id));
  const byDate = (dir) => (a, b) => dir * (a.sortMs - b.sortMs) || byId(a, b);
  const byMetric = (key) => (a, b) =>
    (Number(b[key]) || 0) - (Number(a[key]) || 0) || byDate(-1)(a, b);
  const comparators = {
    newest: byDate(-1),
    oldest: byDate(1),
    mostViews: byMetric("views"),
    mostInteractions: byMetric("interactions"),
    longest: (a, b) =>
      durationForSort(b, -Infinity) - durationForSort(a, -Infinity) ||
      byDate(-1)(a, b),
    shortest: (a, b) =>
      durationForSort(a, Infinity) - durationForSort(b, Infinity) ||
      byDate(1)(a, b),
    titleAz: (a, b) =>
      String(a.topic).localeCompare(String(b.topic), undefined, {
        numeric: true,
      }) || byId(a, b),
  };
  return list.sort(comparators[sort] ?? comparators.newest);
}

/**
 * Gallery cards: ideas that have at least one platform link. Input is the
 * factory mirror's idea cards (`links` is the mirror's array of
 * `{lane|label, url, platform}`; `publish`/`progress`/`duration` come
 * from the payload passthrough).
 * @param {Array} ideas - factoryIdeas toIdeaCard() output
 * @param {Array} [rows=null] - Snapshot rows for analytics enrichment
 * @returns {Array<{id, topic, synopsis, durationSec, publishedAt, sortMs,
 *   links: Array<{lane, platform, url}>, thumb: string|null,
 *   category: string|null, views: number|null, likes: number|null,
 *   comments: number|null, interactions: number|null}>}
 */
export function buildGallery(ideas, rows = null) {
  const usableLinks = (idea) =>
    Array.isArray(idea.links)
      ? idea.links.filter(
          (link) =>
            link &&
            typeof link.url === "string" &&
            /^https?:\/\//.test(link.url),
        )
      : [];
  const cards = (ideas ?? [])
    .filter((idea) => idea && usableLinks(idea).length > 0)
    .map((idea) => {
      const links = usableLinks(idea).map((link) => {
        const lane =
          typeof link.lane === "string"
            ? link.lane
            : typeof link.label === "string"
              ? link.label
              : "";
        return {
          lane,
          platform: link.platform ?? lanePlatform(lane),
          url: link.url,
        };
      });
      let thumb = null;
      for (const link of links) {
        if (!link.lane.startsWith("yt")) continue;
        const videoId = parseYouTubeVideoId(link.url);
        if (videoId) {
          thumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
          break;
        }
      }
      const duration = Number(idea.duration);
      const publishDurations = Object.values(idea.publish ?? {})
        .map((receipt) => Number(receipt?.durationSec))
        .filter((n) => Number.isFinite(n) && n > 0);
      const durationSec =
        Number.isFinite(duration) && duration > 0
          ? duration
          : publishDurations.length
            ? Math.round(Math.max(...publishDurations))
            : null;
      const sortMs = publishedMs(idea);
      const publishedRaw = Number.isFinite(sortMs)
        ? new Date(sortMs).toISOString().slice(0, 10)
        : null;

      const matched = matchRowsForIdea(idea, links, rows);
      let views = null;
      let likes = null;
      let comments = null;
      let interactions = null;

      if (matched.length > 0) {
        views = matched.reduce((sum, r) => sum + numberOr(r.views), 0);
        likes = matched.reduce((sum, r) => sum + numberOr(r.likes), 0);
        comments = matched.reduce((sum, r) => sum + numberOr(r.comments), 0);
        interactions = likes + comments;
      } else if (
        idea.views != null ||
        idea.likes != null ||
        idea.comments != null ||
        idea.interactions != null
      ) {
        views = idea.views != null ? numberOr(idea.views) : null;
        likes = idea.likes != null ? numberOr(idea.likes) : null;
        comments = idea.comments != null ? numberOr(idea.comments) : null;
        interactions =
          idea.interactions != null
            ? numberOr(idea.interactions)
            : likes != null || comments != null
              ? (likes ?? 0) + (comments ?? 0)
              : null;
      } else if (Array.isArray(rows)) {
        views = 0;
        likes = 0;
        comments = 0;
        interactions = 0;
      }

      return {
        id: idea.id,
        topic:
          typeof idea.topic === "string" && idea.topic ? idea.topic : idea.id,
        synopsis:
          typeof idea.note === "string" && idea.note
            ? idea.note
            : typeof idea.content === "string"
              ? idea.content
              : "",
        durationSec,
        publishedAt: publishedRaw,
        sortMs: Number.isFinite(sortMs) ? sortMs : 0,
        links,
        thumb,
        category: resolveCategory(idea),
        views,
        likes,
        comments,
        interactions,
      };
    });
  return cards.sort((a, b) => b.sortMs - a.sortMs);
}
