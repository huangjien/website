import { useMemo, useRef, useState } from "react";
import { useTitle } from "ahooks";
import { useTranslation } from "react-i18next";
import {
  BiBarChartAlt2,
  BiChevronLeft,
  BiChevronRight,
  BiCommentDetail,
  BiLike,
  BiShow,
} from "react-icons/bi";
import { dataApiFetch } from "../lib/dataApiClient";
import { toIdeaCards } from "../lib/factoryIdeas";
import { assertSupportedSchemaVersion } from "../lib/factorySchema";
import {
  buildGallery,
  platformStats,
  sortGallery,
  sumViews,
  topVideos,
  weeklyDelta,
} from "../lib/videosStats";
import { MarkdownContent } from "../components/MarkdownContent";
import EmptyState from "../components/EmptyState";
import Button from "../components/ui/button";
import { Select, SelectItem } from "../components/ui/select";

const EN_US = new Intl.NumberFormat("en-US");
const fmtInt = (value) => EN_US.format(Math.round(value));
const fmtPct = (value) =>
  value === null || value === undefined ? null : `${value}%`;
const fmtViewsPerDay = (value) =>
  value >= 100 ? fmtInt(value) : String(Math.round(value * 10) / 10);

const PLATFORM_I18N = {
  youtube: "videos.platform.youtube",
  bilibili: "videos.platform.bilibili",
  wechat: "videos.platform.wechat",
  other: "videos.platform.other",
};

const VARIANT_I18N = {
  zh: "videos.variant.zh",
  en: "videos.variant.en",
  short: "videos.variant.short",
};

/** Cards per gallery page (3 rows × 4 columns on desktop). */
const PER_PAGE = 12;
const SORT_OPTIONS = [
  { value: "newest", key: "videos.sort.newest" },
  { value: "oldest", key: "videos.sort.oldest" },
  { value: "mostViews", key: "videos.sort.mostViews" },
  { value: "mostInteractions", key: "videos.sort.mostInteractions" },
  { value: "longest", key: "videos.sort.longest" },
  { value: "shortest", key: "videos.sort.shortest" },
  { value: "titleAz", key: "videos.sort.titleAz" },
];

const laneVariantKey = (lane) => {
  const tokens = lane.split("-").slice(1);
  const labels = tokens.map((token) => VARIANT_I18N[token]).filter(Boolean);
  return labels.length ? labels.join(" · ") : null;
};

/** Resolve a promise into {ok, value}; /videos degrades per section. */
const settle = (promise) =>
  Promise.resolve(promise).then(
    (value) => ({ ok: true, value }),
    () => ({ ok: false, value: null }),
  );

const latestByDate = (entries) =>
  (entries ?? [])
    .filter((entry) => entry && typeof entry.path === "string")
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

async function fetchStats(index) {
  const [latest] = latestByDate([index.latest]);
  if (!latest) return null;
  const [previous] = latestByDate(index.snapshots).filter(
    (entry) => entry.date !== latest.date,
  );
  const reportEntry = latestByDate(index.reports)[0] ?? null;
  const [dataR, reportR, prevR] = await Promise.all([
    settle(dataApiFetch(latest.path)),
    reportEntry
      ? settle(dataApiFetch(reportEntry.path, { parse: "text" }))
      : Promise.resolve({ ok: false, value: null }),
    previous
      ? settle(dataApiFetch(previous.path))
      : Promise.resolve({ ok: false, value: null }),
  ]);
  const rows =
    dataR.ok && Array.isArray(dataR.value?.rows) ? dataR.value.rows : null;
  const reportText =
    reportR.ok && typeof reportR.value === "string" && reportR.value.trim()
      ? reportR.value
      : null;
  const generatedMs = Date.parse(dataR.value?.generatedAt) || Date.now();
  const report =
    reportText && reportEntry
      ? { date: reportEntry.date, markdown: reportText }
      : null;
  if (!rows) {
    return report ? { stats: null, report, rows: null } : null;
  }
  return {
    stats: {
      date: latest.date,
      totalViews: sumViews(rows),
      platforms: platformStats(rows),
      top: topVideos(rows, { nowMs: generatedMs }),
      delta: weeklyDelta(rows, prevR.ok ? prevR.value?.rows : null),
      deltaDate: previous && prevR.ok ? previous.date : null,
    },
    report,
    rows,
  };
}

/**
 * Public showcase for the AI Video Factory channel: platform KPIs from the
 * weekly analytics snapshot, the published-video gallery driven by the
 * backlog export, the top uploads and the latest narrative report.
 * All data comes from data-api (server-side token only); every section
 * degrades to static copy when its source is unreachable.
 * @returns {JSX.Element} The rendered videos page.
 */
export default function Videos({ stats, report, gallery, galleryOk }) {
  const { t } = useTranslation();
  useTitle(t("videos.title"));
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const galleryRef = useRef(null);
  const sorted = useMemo(() => sortGallery(gallery, sort), [gallery, sort]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const visible = sorted.slice((safePage - 1) * PER_PAGE, safePage * PER_PAGE);

  const onSortChange = (keys) => {
    setSort([...keys][0] ?? "newest");
    setPage(1);
  };

  const changePage = (next) => {
    setPage(next);
    galleryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className='hallmark-page'>
      <div className='hallmark-videos'>
        <section aria-labelledby='videos-heading'>
          <h1 id='videos-heading'>{t("videos.title")}</h1>
          <p className='hv-sub'>
            {stats
              ? t("videos.subtitle", { date: stats.date })
              : t("videos.subtitleUnavailable")}
          </p>
          <div className='hv-kpi'>
            <b>{stats ? fmtInt(stats.totalViews) : "—"}</b>
            <span>{t("videos.totalViews")}</span>
            {!stats && <em>{t("videos.dataUnavailable")}</em>}
          </div>
        </section>

        {stats && (
          <section aria-labelledby='videos-platforms'>
            <h2 id='videos-platforms'>{t("videos.platformsTitle")}</h2>
            <div className='hv-platforms'>
              {stats.platforms.map((platform) => (
                <div className='hv-card hv-platform' key={platform.key}>
                  <h3>
                    {t(PLATFORM_I18N[platform.key] ?? PLATFORM_I18N.other)}
                  </h3>
                  <p className='hv-num'>{fmtInt(platform.views)}</p>
                  <dl>
                    <div>
                      <dt>{t("videos.statVideos")}</dt>
                      <dd>{fmtInt(platform.videos)}</dd>
                    </div>
                    <div>
                      <dt>{t("videos.statEngagement")}</dt>
                      <dd>{fmtPct(platform.engagementPct) ?? "—"}</dd>
                    </div>
                    {platform.key === "youtube" && (
                      <div>
                        <dt>{t("videos.statRetention")}</dt>
                        <dd>{fmtPct(platform.retentionPct) ?? "—"}</dd>
                      </div>
                    )}
                    {platform.key === "wechat" && (
                      <div>
                        <dd className='hv-note'>
                          {t("videos.statCumulative")}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>
              ))}
            </div>
            {stats.delta && (
              <p className='hv-delta'>
                <b>{t("videos.weeklyDelta")}</b>{" "}
                {stats.delta
                  .map(
                    (d) =>
                      `${t(PLATFORM_I18N[d.key] ?? PLATFORM_I18N.other)} ${
                        d.views >= 0 ? "+" : ""
                      }${fmtInt(d.views)}`,
                  )
                  .join(" · ")}
                {stats.deltaDate && (
                  <span className='hv-dim'>
                    {" "}
                    ({t("videos.deltaHint", { date: stats.deltaDate })})
                  </span>
                )}
              </p>
            )}
          </section>
        )}

        <section
          aria-labelledby='videos-gallery'
          ref={galleryRef}
          className='hv-gallery-section'
        >
          <div className='hv-toolbar'>
            <h2 id='videos-gallery'>{t("videos.galleryTitle")}</h2>
            {galleryOk && gallery.length > 0 && (
              <span className='hv-dim hv-count'>
                {t("videos.galleryCount", { n: gallery.length })}
              </span>
            )}
          </div>
          {galleryOk && gallery.length > 0 ? (
            <>
              <div className='hv-controls'>
                {totalPages > 1 && (
                  <nav
                    className='hv-pagination'
                    aria-label={t("videos.pageInfo", {
                      page: safePage,
                      total: totalPages,
                    })}
                  >
                    <Button
                      variant='outline'
                      size='icon'
                      disabled={safePage <= 1}
                      onClick={() => changePage(safePage - 1)}
                      aria-label={t("videos.pagePrev")}
                    >
                      <BiChevronLeft aria-hidden='true' />
                    </Button>
                    <span className='hv-page-status'>
                      {t("videos.pageInfo", {
                        page: safePage,
                        total: totalPages,
                      })}
                    </span>
                    <Button
                      variant='outline'
                      size='icon'
                      disabled={safePage >= totalPages}
                      onClick={() => changePage(safePage + 1)}
                      aria-label={t("videos.pageNext")}
                    >
                      <BiChevronRight aria-hidden='true' />
                    </Button>
                  </nav>
                )}
                <label className='hv-sort'>
                  <span className='hv-dim'>{t("videos.sortLabel")}</span>
                  <Select
                    className='hv-sort-select'
                    selectedKeys={[sort]}
                    onSelectionChange={onSortChange}
                  >
                    {SORT_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {t(option.key)}
                      </SelectItem>
                    ))}
                  </Select>
                </label>
              </div>
              <div className='hv-grid'>
                {visible.map((card) => (
                  <article className='hv-card hv-video' key={card.id}>
                    {card.thumb && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className='hv-thumb'
                        src={card.thumb}
                        alt=''
                        aria-hidden='true'
                        loading='lazy'
                        width='480'
                        height='360'
                      />
                    )}
                    {card.category && (
                      <span className='hv-category'>{card.category}</span>
                    )}
                    <h3 className='hv-video-topic'>{card.topic}</h3>
                    {card.synopsis && (
                      <p className='hv-synopsis'>{card.synopsis}</p>
                    )}
                    <p className='hv-meta'>
                      {card.durationSec
                        ? t("videos.duration", {
                            minutes: Math.round(card.durationSec / 60),
                          })
                        : null}
                      {card.durationSec && card.publishedAt ? " · " : null}
                      {card.publishedAt
                        ? t("videos.published", { date: card.publishedAt })
                        : null}
                    </p>
                    {(card.views != null ||
                      card.interactions != null ||
                      card.likes != null ||
                      card.comments != null) && (
                      <div
                        className='hv-card-metrics'
                        aria-label={t("videos.metricsAria")}
                      >
                        {card.views != null && (
                          <span
                            className='hv-metric'
                            title={t("videos.metricViews")}
                          >
                            <BiShow aria-hidden='true' />
                            <span>{fmtInt(card.views)}</span>
                          </span>
                        )}
                        {card.interactions != null && (
                          <span
                            className='hv-metric'
                            title={t("videos.metricInteractions")}
                          >
                            <BiBarChartAlt2 aria-hidden='true' />
                            <span>{fmtInt(card.interactions)}</span>
                          </span>
                        )}
                        {card.likes != null && (
                          <span
                            className='hv-metric'
                            title={t("videos.metricLikes")}
                          >
                            <BiLike aria-hidden='true' />
                            <span>{fmtInt(card.likes)}</span>
                          </span>
                        )}
                        {card.comments != null && card.comments > 0 && (
                          <span
                            className='hv-metric'
                            title={t("videos.metricComments")}
                          >
                            <BiCommentDetail aria-hidden='true' />
                            <span>{fmtInt(card.comments)}</span>
                          </span>
                        )}
                      </div>
                    )}
                    <div className='hv-links'>
                      {card.links.map((link) => (
                        <a
                          key={link.lane}
                          className={`hv-link hv-link-${link.platform}`}
                          href={link.url}
                          target='_blank'
                          rel='noopener noreferrer'
                          title={link.lane}
                        >
                          {t(
                            PLATFORM_I18N[link.platform] ?? PLATFORM_I18N.other,
                          )}
                          {laneVariantKey(link.lane) && (
                            <span className='hv-dim'>
                              {" "}
                              {laneVariantKey(link.lane)}
                            </span>
                          )}
                        </a>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : (
            <EmptyState
              message={
                galleryOk ? t("videos.galleryEmpty") : t("videos.galleryError")
              }
            />
          )}
        </section>

        {stats && (
          <section aria-labelledby='videos-top'>
            <h2 id='videos-top'>{t("videos.topTitle")}</h2>
            <TopTable
              rows={stats.top.longform}
              caption={t("videos.topTitle")}
              emptyLabel={t("videos.topEmpty")}
            />
            {stats.top.shorts.length > 0 && (
              <>
                <h3 className='hv-top-shorts'>{t("videos.topShorts")}</h3>
                <TopTable
                  rows={stats.top.shorts}
                  caption={t("videos.topShorts")}
                  emptyLabel={t("videos.topEmpty")}
                />
              </>
            )}
          </section>
        )}

        {report && (
          <section aria-labelledby='videos-report'>
            <h2 id='videos-report'>{t("videos.reportTitle")}</h2>
            <details className='hv-report'>
              <summary>
                {t("videos.reportSummary", { date: report.date })}
              </summary>
              <MarkdownContent className='hv-report-body'>
                {report.markdown}
              </MarkdownContent>
            </details>
          </section>
        )}
      </div>
    </div>
  );
}

/**
 * Ranking table for one top group.
 * @param {{rows: Array, caption: string, emptyLabel: string}} props
 * @returns {JSX.Element} The rendered table.
 */
function TopTable({ rows, caption, emptyLabel }) {
  const { t } = useTranslation();
  if (!rows?.length) {
    return <EmptyState message={emptyLabel} />;
  }
  return (
    <div className='hv-table-scroll'>
      <table>
        <caption className='hv-visually-hidden'>{caption}</caption>
        <thead>
          <tr>
            <th scope='col'>#</th>
            <th scope='col'>{t("videos.colTitle")}</th>
            <th scope='col'>{t("videos.colPlatform")}</th>
            <th scope='col'>{t("videos.colViews")}</th>
            <th scope='col'>{t("videos.topPerDay")}</th>
            <th scope='col'>{t("videos.topAge")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.platform}/${row.id}`}>
              <td>{index + 1}</td>
              <td>{row.title}</td>
              <td>{t(PLATFORM_I18N[row.platform] ?? PLATFORM_I18N.other)}</td>
              <td>{fmtInt(row.views)}</td>
              <td>{fmtViewsPerDay(row.viewsPerDay)}</td>
              <td>{t("videos.days", { n: row.ageDays })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export async function getServerSideProps({ res }) {
  const [indexR, ideasR] = await Promise.all([
    settle(dataApiFetch("assets/analytics/index.json")),
    settle(dataApiFetch("factory/ideas")),
  ]);

  let stats = null;
  let report = null;
  let rows = null;
  if (indexR.ok && indexR.value && typeof indexR.value === "object") {
    try {
      const fetched = await fetchStats(indexR.value);
      if (fetched) {
        stats = fetched.stats;
        report = fetched.report;
        rows = fetched.rows ?? null;
      }
    } catch {
      // degraded: sections stay hidden / show static copy
    }
  }

  let gallery = [];
  let galleryOk = false;
  if (ideasR.ok && ideasR.value && typeof ideasR.value === "object") {
    try {
      assertSupportedSchemaVersion(ideasR.value.schemaVersion);
      gallery = buildGallery(toIdeaCards(ideasR.value.ideas), rows);
      galleryOk = true;
    } catch {
      galleryOk = false;
    }
  }

  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
  return { props: { stats, report, gallery, galleryOk } };
}
