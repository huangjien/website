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
  idea: "outline",
  proposed: "default",
  doing: "success",
  done: "success",
  dropped: "warning",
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
 * Backlog tab: renders the ideas of the single backlog.yaml document as
 * searchable, status-filterable cards.
 * @returns {JSX.Element} The rendered backlog tab.
 */
export default function BacklogTab() {
  const { t } = useTranslation();
  const [filterValue, setFilterValue] = useState("");
  const [debouncedFilter, setDebouncedFilter] = useState("");
  const [status, setStatus] = useState("candidate");

  const { data, loading, error, refresh } = useRequest(
    () => fetchAdminResource("backlog"),
    {
      cacheKey: "admin-backlog",
    },
  );

  useDebounceEffect(
    () => {
      setDebouncedFilter(filterValue);
    },
    [filterValue],
    { wait: 500 },
  );

  // Newest first: updated date wins, created date is the fallback;
  // ideas without dates keep their document order (stable sort).
  const ideas = useMemo(() => {
    const list = data?.ideas || [];
    const timeOf = (idea) => {
      const raw = idea?.updated || idea?.created || "";
      const parsed = Date.parse(raw);
      return Number.isNaN(parsed) ? 0 : parsed;
    };
    return [...list].sort((a, b) => timeOf(b) - timeOf(a));
  }, [data]);
  const statuses = useMemo(
    () => [...new Set(ideas.map((item) => item.status || "?"))],
    [ideas],
  );

  const filtered = useMemo(() => {
    const word = debouncedFilter.trim().toLowerCase();
    return ideas.filter((item) => {
      const itemStatus = item.status || "?";
      const matchesStatus =
        !status ||
        (status === "candidate"
          ? ["idea", "proposed"].includes(itemStatus)
          : itemStatus === status);
      if (!matchesStatus) return false;
      if (!word) return true;
      return [item.id, item.topic, item.note, ...(item.anchors ?? [])]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(word));
    });
  }, [ideas, debouncedFilter, status]);

  if (loading && !data) {
    return <TabLoading rows={4} />;
  }
  if (error) {
    return <TabError message={error.message} onRetry={refresh} />;
  }
  if (data?.parseError) {
    return (
      <TabError
        message={`${t("admin.backlog.parse_error")} (${data.parseError})`}
        onRetry={refresh}
      />
    );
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
            <SelectItem value=''>{t("admin.backlog.status_all")}</SelectItem>
            {statuses.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </Select>
        </label>
        <span className='text-muted-foreground text-sm'>
          {t("global.total", { total: filtered.length })}
        </span>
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
                {idea.status || "?"}
              </Badge>
            </div>
            {(idea.created || idea.updated) && (
              <p className='text-xs text-muted-foreground mt-1'>
                {[
                  idea.created && `created ${idea.created}`,
                  idea.updated && `updated ${idea.updated}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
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
        <EmptyState message={t("admin.backlog.empty")} />
      )}
    </div>
  );
}
