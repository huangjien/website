"use client";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRequest, useDebounceEffect } from "ahooks";
import { BiSearch } from "react-icons/bi";
import Badge from "../ui/badge";
import Input from "../ui/input";
import EmptyState from "../EmptyState";
import { Select, SelectItem } from "../ui/select";
import { fetchAdminResource } from "../../lib/useAdminResource";
import { MarkdownContent } from "../MarkdownContent";
import { TabError, TabLoading } from "./TabStates";

const STATUS_VARIANT = {
  proposed: "outline",
  idea: "default",
  drafting: "default",
  drafted: "success",
  dropped: "warning",
  doing: "success",
  done: "success",
};

// Full backlog status vocabulary, in pipeline order. Statuses found in the
// data but missing here are still listed (discovered at render time).
const STATUS_ORDER = ["proposed", "idea", "drafting", "drafted", "dropped"];

// The backlog document keeps the open queue only; these groups name the
// halves: open work vs the archive.
const OPEN_STATUSES = ["proposed", "idea", "drafting"];
const ARCHIVE_STATUSES = ["drafted", "dropped"];

const statusKey = (idea) => idea?.status || "?";

const statusLabel = (status, t) =>
  status === "?"
    ? status
    : t(`admin.backlog.status_${status}`, { defaultValue: status });

/**
 * Split `progress` receipts into finished stage receipts and the dotted
 * `<lane>.partial` markers the video factory stamps mid-run (each carries
 * a JSON body with a `stopped` step). Mirrors the run-record vocabulary:
 * receipts ≈ succeeded, partial ≈ in progress.
 * @param {Object} progress
 * @returns {{receipts: string[], partials: Array<{lane: string, stopped: string}>}}
 */
const runInfo = (progress) => {
  const entries = Object.entries(progress ?? {});
  const receipts = entries
    .filter(([key]) => !key.endsWith(".partial"))
    .map(([key]) => key);
  const partials = entries
    .filter(([key]) => key.endsWith(".partial"))
    .map(([key, value]) => {
      let stopped = "";
      try {
        stopped = JSON.parse(value)?.stopped || "";
      } catch {
        // unparseable receipt — the lane name still identifies the run
      }
      return { lane: key.replace(/\.partial$/, ""), stopped };
    });
  return { receipts, partials };
};

/**
 * Split text into strings and anchor elements for bare http(s) URLs.
 * Trailing CJK/ASCII punctuation stays outside the link.
 * @param {string} text
 * @returns {Array<string|JSX.Element>} Alternating text/link segments.
 */
const URL_PATTERN = /https?:\/\/\S+/g;
function linkifySegments(text) {
  const segments = [];
  let cursor = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    let url = match[0];
    while (url && /[)）.,;:!?"'】」』。，；、！？]$/.test(url)) {
      url = url.slice(0, -1);
    }
    const start = match.index;
    if (start > cursor) {
      segments.push(text.slice(cursor, start));
    }
    segments.push(
      <a
        key={url}
        href={url}
        target='_blank'
        rel='noopener noreferrer'
        className='text-primary hover:underline break-all'
      >
        {url}
      </a>,
    );
    cursor = start + url.length;
  }
  if (cursor < text.length) {
    segments.push(text.slice(cursor));
  }
  return segments;
}

/**
 * Backlog tab: renders the factory database's ideas (the mirror pushed to
 * the data API) as searchable, status-filterable cards.
 * @returns {JSX.Element} The rendered backlog tab.
 */
export default function BacklogTab() {
  const { t } = useTranslation();
  const [filterValue, setFilterValue] = useState("");
  const [debouncedFilter, setDebouncedFilter] = useState("");
  const [status, setStatus] = useState("candidate");
  const [runs, setRuns] = useState("");
  const [project, setProject] = useState("");

  const { data, loading, error, refresh } = useRequest(
    () => fetchAdminResource("factory/ideas"),
    {
      cacheKey: "admin-factory-ideas",
    },
  );

  useDebounceEffect(
    () => {
      setDebouncedFilter(filterValue);
    },
    [filterValue],
    { wait: 500 },
  );

  // Highest judge score first; ties break by rank (rank 1 is best);
  // ideas without a verdict sink below ranked ones, newest first
  // (created date wins; undated ideas keep the mirror's ordinal order).
  const ideas = useMemo(() => {
    const list = data?.ideas || [];
    const timeOf = (idea) => {
      const parsed = Date.parse(idea?.created || "");
      return Number.isNaN(parsed) ? 0 : parsed;
    };
    return [...list].sort((a, b) => {
      const scoreA = a?.judge?.score;
      const scoreB = b?.judge?.score;
      if (scoreA == null || scoreB == null) {
        if (scoreA != null) return -1;
        if (scoreB != null) return 1;
      } else if (scoreA !== scoreB) {
        return scoreB - scoreA;
      }
      const rankA = a?.judge?.rank;
      const rankB = b?.judge?.rank;
      if (rankA == null || rankB == null) {
        if (rankA != null) return -1;
        if (rankB != null) return 1;
      } else if (rankA !== rankB) {
        return rankA - rankB;
      }
      return timeOf(b) - timeOf(a);
    });
  }, [data]);
  const statuses = useMemo(
    () => [...new Set(ideas.map((item) => statusKey(item)))],
    [ideas],
  );
  const statusCounts = useMemo(() => {
    const counts = {};
    for (const item of ideas) {
      const s = statusKey(item);
      counts[s] = (counts[s] || 0) + 1;
    }
    return counts;
  }, [ideas]);

  const filtered = useMemo(() => {
    const word = debouncedFilter.trim().toLowerCase();
    return ideas.filter((item) => {
      const itemStatus = statusKey(item);
      const matchesStatus =
        !status ||
        (status === "candidate"
          ? ["idea", "proposed"].includes(itemStatus)
          : status === "open"
            ? OPEN_STATUSES.includes(itemStatus)
            : status === "archive"
              ? ARCHIVE_STATUSES.includes(itemStatus)
              : itemStatus === status);
      if (!matchesStatus) return false;
      const info = runInfo(item.progress);
      const matchesRuns =
        !runs ||
        (runs === "receipts"
          ? info.receipts.length > 0
          : info.partials.length > 0);
      if (!matchesRuns) return false;
      const matchesProject =
        !project ||
        (project === "linked" ? Boolean(item.project) : !item.project);
      if (!matchesProject) return false;
      if (!word) return true;
      return [item.id, item.topic, item.note, ...(item.anchors ?? [])]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(word));
    });
  }, [ideas, debouncedFilter, status, runs, project]);

  if (loading && !data) {
    return <TabLoading rows={4} />;
  }
  if (error) {
    return <TabError message={error.message} onRetry={refresh} />;
  }

  return (
    <div className='min-h-max' data-testid='backlog-tab'>
      <div className='lg:inline-flex flex-wrap justify-center gap-8 items-center m-1'>
        <Input
          isClearable
          className='w-auto sm:max-w-[33%] mr-4'
          placeholder={t("global.search")}
          startContent={<BiSearch />}
          value={filterValue}
          onClear={() => setFilterValue("")}
          onChange={(e) => setFilterValue(e.target.value)}
        />
        <label className='flex items-center text-muted-foreground text-sm'>
          {t("admin.backlog.status")}:
          <Select
            className='ml-2 w-40'
            selectedKeys={status ? [status] : []}
            onSelectionChange={(selection) => {
              const next = [...selection][0] ?? "";
              setStatus(next);
            }}
          >
            <SelectItem value='candidate'>
              {t("admin.backlog.status_candidate")}
            </SelectItem>
            <SelectItem value='open'>
              {t("admin.backlog.status_open")}
            </SelectItem>
            <SelectItem value='archive'>
              {t("admin.backlog.status_archive")}
            </SelectItem>
            <SelectItem value=''>{t("admin.backlog.status_all")}</SelectItem>
            {[...new Set([...STATUS_ORDER, ...statuses])].map((item) => (
              <SelectItem key={item} value={item}>
                {statusLabel(item, t)} ({statusCounts[item] || 0})
              </SelectItem>
            ))}
          </Select>
        </label>
        <label className='flex items-center text-muted-foreground text-sm'>
          {t("admin.backlog.runs")}:
          <Select
            className='ml-2 w-40'
            testId='select-runs'
            selectedKeys={runs ? [runs] : []}
            onSelectionChange={(selection) => {
              const next = [...selection][0] ?? "";
              setRuns(next);
            }}
          >
            <SelectItem value=''>{t("admin.backlog.run_all")}</SelectItem>
            <SelectItem value='receipts'>
              {t("admin.backlog.run_receipts")}
            </SelectItem>
            <SelectItem value='in_progress'>
              {t("admin.backlog.run_in_progress")}
            </SelectItem>
          </Select>
        </label>
        <label className='flex items-center text-muted-foreground text-sm'>
          {t("admin.backlog.project")}:
          <Select
            className='ml-2 w-40'
            testId='select-project'
            selectedKeys={project ? [project] : []}
            onSelectionChange={(selection) => {
              const next = [...selection][0] ?? "";
              setProject(next);
            }}
          >
            <SelectItem value=''>{t("admin.backlog.project_all")}</SelectItem>
            <SelectItem value='linked'>
              {t("admin.backlog.project_linked")}
            </SelectItem>
            <SelectItem value='none'>
              {t("admin.backlog.project_none")}
            </SelectItem>
          </Select>
        </label>
        <span className='text-muted-foreground text-sm'>
          {t("global.total", { total: filtered.length })}
        </span>
        {data?.importedAt && (
          <span className='text-muted-foreground text-sm'>
            {t("admin.backlog.as_of", {
              time: data.importedAt.slice(0, 16).replace("T", " "),
            })}
          </span>
        )}
      </div>

      <div className='grid gap-4 md:grid-cols-2 m-2'>
        {filtered.map((idea, index) => (
          <article
            key={idea.id || idea.topic || index}
            data-testid='backlog-card'
            className='rounded-xl glass p-4 shadow-sm flex flex-col'
          >
            <div className='flex items-start justify-between gap-2'>
              <h3 className='text-lg font-semibold text-foreground'>
                {idea.topic || idea.id}
              </h3>
              <Badge variant={STATUS_VARIANT[idea.status] || "outline"}>
                {statusLabel(statusKey(idea), t)}
              </Badge>
            </div>
            {idea.created && (
              <p className='text-xs text-muted-foreground mt-1'>
                {idea.created && `created ${idea.created}`}
              </p>
            )}
            {idea.note && (
              <p className='text-sm mt-2 text-foreground/90'>
                {linkifySegments(idea.note)}
              </p>
            )}
            {Array.isArray(idea.anchors) && idea.anchors.length > 0 && (
              <div className='flex flex-wrap gap-1 mt-2'>
                {idea.anchors.map((anchor) => (
                  <span
                    key={anchor}
                    className='text-xs rounded-full bg-muted px-2 py-0.5 text-muted-foreground'
                  >
                    {anchor}
                  </span>
                ))}
              </div>
            )}
            {idea.source && (
              <p className='text-xs text-muted-foreground mt-2 break-all'>
                source: {idea.source}
              </p>
            )}
            {idea.project && (
              <p className='text-xs text-muted-foreground mt-2 break-all'>
                project: {idea.project}
              </p>
            )}
            {(() => {
              const info = runInfo(idea.progress);
              if (info.receipts.length === 0 && info.partials.length === 0)
                return null;
              return (
                <div className='flex flex-wrap gap-1 mt-2'>
                  {info.receipts.map((receipt) => (
                    <span
                      key={receipt}
                      className='text-xs rounded-full bg-muted px-2 py-0.5 text-muted-foreground'
                    >
                      ✓ {receipt}
                    </span>
                  ))}
                  {info.partials.map(({ lane, stopped }) => (
                    <span
                      key={lane}
                      className='text-xs rounded-full bg-primary/10 px-2 py-0.5 text-primary'
                    >
                      ⟳ {lane}
                      {stopped
                        ? ` · ${t("admin.backlog.stopped_at", {
                            defaultValue: "stopped at",
                          })} ${stopped}`
                        : ""}
                    </span>
                  ))}
                </div>
              );
            })()}
            {idea.judge &&
              typeof idea.judge === "object" &&
              (idea.judge.score || idea.judge.rank || idea.judge.judged_at) && (
                <div className='flex flex-wrap gap-1 mt-2'>
                  {idea.judge.score && (
                    <span className='text-xs rounded-full bg-muted px-2 py-0.5 text-muted-foreground'>
                      score {idea.judge.score}
                    </span>
                  )}
                  {idea.judge.rank && (
                    <span className='text-xs rounded-full bg-muted px-2 py-0.5 text-muted-foreground'>
                      rank {idea.judge.rank}
                    </span>
                  )}
                  {idea.judge.judged_at && (
                    <span className='text-xs rounded-full bg-muted px-2 py-0.5 text-muted-foreground'>
                      judged {String(idea.judge.judged_at).slice(0, 10)}
                    </span>
                  )}
                </div>
              )}
            {Array.isArray(idea.links) && idea.links.length > 0 && (
              <div className='flex flex-wrap gap-1 mt-2'>
                {idea.links.map((link) => {
                  const label = typeof link === "string" ? link : link.label;
                  const url = typeof link === "string" ? link : link.url;
                  return (
                    <a
                      key={url + label}
                      href={url}
                      target='_blank'
                      rel='noopener noreferrer'
                      className='text-xs rounded-full bg-muted px-2 py-0.5 text-primary hover:underline break-all'
                      title={link.platform || undefined}
                    >
                      {label || url}
                    </a>
                  );
                })}
              </div>
            )}
            {idea.content && (
              <details className='mt-2'>
                <summary className='text-sm text-muted-foreground cursor-pointer'>
                  {t("admin.backlog.content")}
                </summary>
                <div className='mt-2 max-h-[50vh] overflow-auto rounded-md bg-muted/40 p-3'>
                  <MarkdownContent className='prose prose-sm prose-stone dark:prose-invert max-w-none'>
                    {idea.content}
                  </MarkdownContent>
                </div>
              </details>
            )}
          </article>
        ))}
      </div>

      {filtered.length === 0 && (
        <EmptyState
          message={
            data?.schemaVersion === null
              ? t("admin.backlog.no_data")
              : t("admin.backlog.empty")
          }
        />
      )}
    </div>
  );
}
