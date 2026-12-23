"use client";
import { useState } from "react";
import { useRequest } from "ahooks";
import { useTranslation } from "react-i18next";
import { BiBook, BiCheck, BiCopy, BiSearch, BiX } from "react-icons/bi";
import Badge from "../ui/badge";
import Button from "../ui/button";
import Input from "../ui/input";
import EmptyState from "../EmptyState";
import { Select, SelectItem } from "../ui/select";
import { fetchAdminResource } from "../../lib/useAdminResource";
import { detectStructured } from "../../lib/structuredText";
import { MarkdownContent } from "../MarkdownContent";
import { TabError, TabLoading } from "./TabStates";

/** Cards per rows view; cards are tall, so fewer per page than tables. */
const PER_PAGE = 10;

/** Columns that carry no information (constant or owner-only). */
const HIDDEN_COLUMNS = new Set(["idx", "source", "user_id"]);

/** Meta-ish columns that render as compact chips next to the title. */
const CHIP_COLUMNS = new Set([
  "language",
  "language_code",
  "updated_at",
  "created_at",
]);

/** Field values longer than this render as full-width markdown blocks. */
const LONG_FIELD_MIN_CHARS = 60;

const asText = (value) =>
  value === null || value === undefined
    ? ""
    : typeof value === "string"
      ? value
      : JSON.stringify(value);

/**
 * A row key as a compact monospace chip; clicking copies the full id.
 * @param {Object} props
 * @param {string} props.value - The id.
 * @param {string|null} props.copied - The id currently marked copied.
 * @param {Function} props.onCopy - Copy handler.
 * @returns {JSX.Element} The rendered id chip.
 */
const IdChip = ({ value, copied, onCopy }) => {
  const { t } = useTranslation();
  const isCopied = copied === value;
  return (
    <button
      type='button'
      data-testid='corpus-id-chip'
      onClick={() => onCopy(value)}
      title={isCopied ? t("global.copy_to_clipboard") : value}
      aria-label={isCopied ? t("global.copy_to_clipboard") : value}
      className='inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground hover:text-foreground'
    >
      {isCopied ? (
        <BiCheck size='1em' aria-hidden='true' />
      ) : (
        <BiCopy size='1em' aria-hidden='true' />
      )}
      <span className='truncate'>
        {isCopied ? t("global.copy_to_clipboard") : value}
      </span>
    </button>
  );
};

/**
 * One corpus row as a card: the key chip plus title and meta chips in the
 * header, short columns as compact label/value rows, and long columns as
 * full-width markdown blocks.
 * @param {Object} props
 * @param {Object} props.row - The corpus row (source columns).
 * @param {string[]} props.columns - Visible columns for this table.
 * @param {string} props.idColumn - The column holding the row key.
 * @param {string|null} props.copiedId - The id currently marked copied.
 * @param {Function} props.onCopy - Copy handler for the id chip.
 * @returns {JSX.Element} The rendered card.
 */
const RowCard = ({ row, columns, idColumn, copiedId, onCopy }) => {
  const titleText = asText(row.title);
  const chipEntries = columns
    .filter(
      (column) =>
        column !== idColumn &&
        column !== "title" &&
        CHIP_COLUMNS.has(column) &&
        asText(row[column]),
    )
    .map((column) => [column, asText(row[column])]);
  const bodyEntries = columns
    .filter(
      (column) =>
        column !== idColumn && column !== "title" && !CHIP_COLUMNS.has(column),
    )
    .map((column) => [column, asText(row[column])]);
  const shortEntries = bodyEntries.filter(
    ([, text]) => text.length <= LONG_FIELD_MIN_CHARS,
  );
  const longEntries = bodyEntries.filter(
    ([, text]) => text.length > LONG_FIELD_MIN_CHARS,
  );

  return (
    <article
      data-testid='corpus-row-card'
      className='rounded-xl glass p-4 shadow-sm space-y-3'
    >
      <header className='flex flex-wrap items-center gap-2'>
        {typeof row[idColumn] === "string" && (
          <IdChip value={row[idColumn]} copied={copiedId} onCopy={onCopy} />
        )}
        {titleText && <h3 className='font-medium text-base'>{titleText}</h3>}
        {chipEntries.map(([column, text]) => (
          <Badge key={column} variant='outline'>
            {text}
          </Badge>
        ))}
      </header>
      {shortEntries.length > 0 && (
        <dl className='space-y-1 text-sm'>
          {shortEntries.map(([column, text]) => (
            <div key={column} className='flex gap-2'>
              <dt className='font-mono text-xs text-muted-foreground pt-0.5 shrink-0'>
                {column}
              </dt>
              <dd className='min-w-0 break-words'>{text || "—"}</dd>
            </div>
          ))}
        </dl>
      )}
      {longEntries.map(([column, text]) => {
        const structured = detectStructured(text);
        return (
          <section key={column} className='space-y-1'>
            <div className='font-mono text-xs text-muted-foreground'>
              {column}
              {structured && (
                <Badge variant='outline' className='ms-2 font-sans'>
                  {structured.format.toUpperCase()}
                </Badge>
              )}
            </div>
            <div className='rounded-md border p-3 max-h-96 overflow-y-auto text-sm leading-relaxed'>
              {structured ? (
                <pre className='font-mono text-xs whitespace-pre overflow-x-auto m-0'>
                  <code>{structured.text}</code>
                </pre>
              ) : (
                <MarkdownContent>{text}</MarkdownContent>
              )}
            </div>
          </section>
        );
      })}
    </article>
  );
};

/**
 * Corpus tab: browse the data-api corpus tables and run semantic search
 * against the Vectorize index through the site's session-guarded proxy.
 * Default view paginates the selected table's rows (manifest columns,
 * minus the constant `idx`/`source` pair; long cells become a full-text
 * textarea). A committed query switches to the match view with score,
 * source table, title and snippet.
 * @returns {JSX.Element} The rendered corpus tab.
 */
export default function CorpusTab() {
  const { t } = useTranslation();
  const [table, setTable] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(null);
  const [page, setPage] = useState(1);
  const [copiedId, setCopiedId] = useState(null);

  const copyId = async (value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(value);
      setTimeout(() => {
        setCopiedId((current) => (current === value ? null : current));
      }, 1500);
    } catch {
      // Clipboard unavailable (e.g. insecure context); the tooltip still
      // shows the full id.
    }
  };

  const schema = useRequest(() => fetchAdminResource("corpus/schema"), {
    cacheKey: "admin-corpus-schema",
  });

  const tableNames = Object.keys(schema.data?.tables ?? {});
  const activeTable = tableNames.includes(table)
    ? table
    : (tableNames[0] ?? "");
  const columns = (schema.data?.tables?.[activeTable]?.columns ?? []).filter(
    (column) => !HIDDEN_COLUMNS.has(column),
  );
  const idColumn =
    schema.data?.tables?.[activeTable]?.key?.[0] ?? columns[0] ?? null;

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
    setPage(1);
    hits.run(next).catch(() => {});
  };

  const clearSearch = () => {
    setSearch(null);
    setQuery("");
    setPage(1);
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
  const totalPages = Math.max(1, Math.ceil(rowList.length / PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = rowList.slice(
    (safePage - 1) * PER_PAGE,
    safePage * PER_PAGE,
  );
  const matches = Array.isArray(hits.data?.matches) ? hits.data.matches : [];

  return (
    <div className='min-h-max' data-testid='corpus-tab'>
      <div className='rounded-xl glass p-4 shadow-sm m-2 space-y-3'>
        <div className='flex flex-wrap items-end gap-4'>
          <label className='flex flex-col gap-1'>
            <span className='sr-only'>{t("admin.corpus.table")}</span>
            <Select
              data-testid='corpus-table-select'
              className='w-56'
              selectedKeys={[activeTable]}
              onSelectionChange={(selection) => {
                const next = [...selection][0];
                if (!next || next === activeTable) return;
                setTable(next);
                setPage(1);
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
          <label className='flex flex-col gap-1'>
            <span className='sr-only'>{t("admin.corpus.search")}</span>
            <div className='relative w-72 [&_input]:pr-16'>
              <Input
                data-testid='corpus-search-input'
                aria-label={t("admin.corpus.search")}
                className='w-full'
                placeholder={t("admin.corpus.searchPlaceholder")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") runSearch();
                }}
              />
              <div className='absolute end-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5'>
                {query && (
                  <Button
                    size='icon'
                    variant='ghost'
                    className='h-7 w-7'
                    onClick={clearSearch}
                    aria-label={t("admin.corpus.clear")}
                  >
                    <BiX aria-hidden='true' />
                  </Button>
                )}
                <Button
                  size='icon'
                  variant='ghost'
                  className='h-7 w-7'
                  onClick={runSearch}
                  disabled={!query.trim()}
                  aria-label={t("admin.corpus.search")}
                >
                  <BiSearch aria-hidden='true' />
                </Button>
              </div>
            </div>
          </label>
          {search && (
            <span className='text-sm text-muted-foreground'>
              {t("admin.corpus.searching", { query: search })}
            </span>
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
                      ID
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
                        {Math.round(match.score * 100)}%
                      </td>
                      <td className='px-3 py-2'>
                        <Badge variant='outline'>{match.table}</Badge>
                      </td>
                      <td className='px-3 py-2'>
                        <IdChip
                          value={match.id}
                          copied={copiedId}
                          onCopy={copyId}
                        />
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
        <>
          {totalPages > 1 && (
            <nav
              data-testid='corpus-pagination'
              aria-label={t("admin.corpus.pageInfo", {
                page: safePage,
                total: totalPages,
              })}
              className='flex items-center justify-center gap-2 m-2 mb-3'
            >
              <Button
                size='icon'
                variant='outline'
                disabled={safePage <= 1}
                onClick={() => setPage(safePage - 1)}
                aria-label={t("admin.corpus.pagePrev")}
              >
                ‹
              </Button>
              <span className='text-sm text-muted-foreground tabular-nums'>
                {t("admin.corpus.pageInfo", {
                  page: safePage,
                  total: totalPages,
                })}
              </span>
              <Button
                size='icon'
                variant='outline'
                disabled={safePage >= totalPages}
                onClick={() => setPage(safePage + 1)}
                aria-label={t("admin.corpus.pageNext")}
              >
                ›
              </Button>
            </nav>
          )}
          <div className='space-y-3 m-2' data-testid='corpus-rows-list'>
            {visibleRows.map((row, index) => (
              <RowCard
                key={row[idColumn] ?? index}
                row={row}
                columns={columns}
                idColumn={idColumn}
                copiedId={copiedId}
                onCopy={copyId}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
