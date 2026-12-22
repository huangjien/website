"use client";
import { useState } from "react";
import { useRequest } from "ahooks";
import { useTranslation } from "react-i18next";
import { BiBook, BiSearch, BiX } from "react-icons/bi";
import Badge from "../ui/badge";
import Button from "../ui/button";
import Input from "../ui/input";
import EmptyState from "../EmptyState";
import { Select, SelectItem } from "../ui/select";
import { fetchAdminResource } from "../../lib/useAdminResource";
import { TabError, TabLoading } from "./TabStates";

const CELL_LIMIT = 120;

/** Truncate a cell value for the table; the full text stays in `title`. */
const cellText = (value) => {
  const text =
    value === null || value === undefined
      ? ""
      : typeof value === "string"
        ? value
        : JSON.stringify(value);
  return text.length > CELL_LIMIT ? `${text.slice(0, CELL_LIMIT)}…` : text;
};

const scoreLabel = (score) => `${Math.round(score * 100)}%`;

/**
 * Corpus tab: browse the data-api corpus tables and run semantic search
 * against the Vectorize index through the site's session-guarded proxy.
 * Default view lists the selected table's rows (columns from the
 * manifest); a committed query switches to the match view with score,
 * source table, title and snippet.
 * @returns {JSX.Element} The rendered corpus tab.
 */
export default function CorpusTab() {
  const { t } = useTranslation();
  const [table, setTable] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(null);

  const schema = useRequest(() => fetchAdminResource("corpus/schema"), {
    cacheKey: "admin-corpus-schema",
  });

  const tableNames = Object.keys(schema.data?.tables ?? {});
  const activeTable = tableNames.includes(table)
    ? table
    : (tableNames[0] ?? "");
  const columns = schema.data?.tables?.[activeTable]?.columns ?? [];

  const rows = useRequest(
    () => fetchAdminResource("corpus/row", { params: { table: activeTable } }),
    { refreshDeps: [activeTable], ready: activeTable !== "" },
  );

  const hits = useRequest(
    (q) =>
      fetchAdminResource("corpus/search", {
        method: "POST",
        body: { query: q, table: activeTable || undefined, k: 12 },
      }),
    { manual: true },
  );

  const runSearch = () => {
    const next = query.trim();
    if (!next) return;
    setSearch(next);
    hits.run(next).catch(() => {});
  };

  const clearSearch = () => {
    setSearch(null);
    setQuery("");
    hits.mutate(null);
  };

  if (schema.loading && !schema.data) {
    return <TabLoading rows={3} />;
  }
  if (schema.error) {
    return <TabError message={schema.error.message} onRetry={schema.refresh} />;
  }
  if (tableNames.length === 0) {
    return <EmptyState message={t("admin.corpus.noData")} icon={BiBook} />;
  }

  const rowList = Array.isArray(rows.data?.rows) ? rows.data.rows : [];
  const matches = Array.isArray(hits.data?.matches) ? hits.data.matches : [];

  return (
    <div className='min-h-max' data-testid='corpus-tab'>
      <div className='rounded-xl glass p-4 shadow-sm m-2 space-y-3'>
        <div className='flex flex-wrap items-end gap-4'>
          <label className='flex flex-col gap-1 text-sm text-muted-foreground'>
            {t("admin.corpus.table")}
            <Select
              data-testid='corpus-table-select'
              className='w-56'
              selectedKeys={[activeTable]}
              onSelectionChange={(selection) => {
                const next = [...selection][0];
                if (!next || next === activeTable) return;
                setTable(next);
                // Stale matches from the previous table would mislead.
                setSearch(null);
                hits.mutate(null);
              }}
            >
              {tableNames.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </Select>
          </label>
          <label className='flex flex-col gap-1 text-sm text-muted-foreground'>
            {t("admin.corpus.search")}
            <Input
              data-testid='corpus-search-input'
              className='w-72'
              placeholder={t("admin.corpus.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") runSearch();
              }}
            />
          </label>
          <Button
            data-testid='corpus-search-run'
            variant='secondary'
            onClick={runSearch}
            disabled={!query.trim()}
          >
            <BiSearch aria-hidden='true' /> {t("admin.corpus.search")}
          </Button>
          {search && (
            <Button
              data-testid='corpus-search-clear'
              variant='outline'
              onClick={clearSearch}
            >
              <BiX aria-hidden='true' /> {t("admin.corpus.clear")}
            </Button>
          )}
        </div>
        {search && hits.error && (
          <p
            data-testid='corpus-search-error'
            className='text-sm text-destructive'
          >
            {hits.error.message}
          </p>
        )}
      </div>

      {search ? (
        hits.loading ? (
          <TabLoading rows={5} />
        ) : hits.data ? (
          matches.length === 0 ? (
            <EmptyState message={t("admin.corpus.noMatches")} icon={BiBook} />
          ) : (
            <div className='overflow-x-auto rounded-md border m-2'>
              <table
                data-testid='corpus-matches-table'
                className='w-full text-sm'
              >
                <thead>
                  <tr className='border-b bg-muted/50'>
                    <th
                      scope='col'
                      className='px-3 py-2 text-start font-medium'
                    >
                      {t("admin.corpus.score")}
                    </th>
                    <th
                      scope='col'
                      className='px-3 py-2 text-start font-medium'
                    >
                      {t("admin.corpus.table")}
                    </th>
                    <th
                      scope='col'
                      className='px-3 py-2 text-start font-medium'
                    >
                      {t("admin.corpus.title")}
                    </th>
                    <th
                      scope='col'
                      className='px-3 py-2 text-start font-medium'
                    >
                      {t("admin.corpus.snippet")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map((match) => (
                    <tr
                      key={`${match.table}/${match.id}`}
                      className='border-b last:border-b-0'
                    >
                      <td className='px-3 py-2 font-mono whitespace-nowrap'>
                        {scoreLabel(match.score)}
                      </td>
                      <td className='px-3 py-2'>
                        <Badge variant='outline'>{match.table}</Badge>
                      </td>
                      <td className='px-3 py-2 font-medium'>{match.title}</td>
                      <td className='px-3 py-2 text-muted-foreground'>
                        {match.snippet || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null
      ) : rows.loading && !rows.data ? (
        <TabLoading rows={5} />
      ) : rows.error ? (
        <TabError message={rows.error.message} onRetry={rows.refresh} />
      ) : rowList.length === 0 ? (
        <EmptyState message={t("admin.corpus.noData")} icon={BiBook} />
      ) : (
        <div className='overflow-x-auto rounded-md border m-2'>
          <table data-testid='corpus-rows-table' className='w-full text-sm'>
            <thead>
              <tr className='border-b bg-muted/50'>
                {columns.map((column) => (
                  <th
                    key={column}
                    scope='col'
                    className='px-3 py-2 text-start font-mono font-medium'
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rowList.map((row, index) => (
                <tr
                  key={row[columns[0]] ?? index}
                  className='border-b last:border-b-0 align-top'
                >
                  {columns.map((column) => (
                    <td key={column} className='px-3 py-2 max-w-xs'>
                      <span title={String(row[column] ?? "")}>
                        {cellText(row[column]) || "—"}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
