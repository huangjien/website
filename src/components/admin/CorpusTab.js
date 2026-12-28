"use client";
import { useState } from "react";
import { useRequest } from "ahooks";
import { useTranslation } from "react-i18next";
import { BiBook, BiPencil, BiSearch, BiTrash, BiX } from "react-icons/bi";
import Badge from "../ui/badge";
import Button from "../ui/button";
import Input from "../ui/input";
import EmptyState from "../EmptyState";
import { Select, SelectItem } from "../ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../ui/dialog";
import { fetchAdminResource } from "../../lib/useAdminResource";
import { detectStructured } from "../../lib/structuredText";
import { MarkdownContent } from "../MarkdownContent";
import { PaginationCluster, TabError, TabLoading } from "./TabStates";

/** Default cards per rows view; cards are tall, so fewer than tables. */
const DEFAULT_PER_PAGE = 10;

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
 * One corpus row as a card: the title (full id on hover) and meta chips
 * in the header, short columns as compact label/value rows, and long
 * columns as full-width markdown blocks.
 * @param {Object} props
 * @param {Object} props.row - The corpus row (source columns).
 * @param {string[]} props.columns - Visible columns for this table.
 * @param {string} props.idColumn - The column holding the row key.
 * @returns {JSX.Element} The rendered card.
 */
const RowCard = ({ row, columns, idColumn, onEdit, onDelete }) => {
  const { t } = useTranslation();
  const onEditLabel = t("admin.corpus.edit");
  const onDeleteLabel = t("admin.corpus.delete");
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
        {titleText && (
          <h3
            className='font-medium text-base'
            title={
              typeof row[idColumn] === "string" ? row[idColumn] : undefined
            }
          >
            {titleText}
          </h3>
        )}
        {chipEntries.map(([column, text]) => (
          <Badge key={column} variant='outline'>
            {text}
          </Badge>
        ))}
        {onEdit && (
          <span className='ms-auto flex items-center gap-0.5'>
            <Button
              size='icon'
              variant='ghost'
              className='h-7 w-7'
              onClick={onEdit}
              aria-label={onEditLabel}
              title={onEditLabel}
            >
              <BiPencil aria-hidden='true' />
            </Button>
            <Button
              size='icon'
              variant='ghost'
              className='h-7 w-7'
              onClick={onDelete}
              aria-label={onDeleteLabel}
              title={onDeleteLabel}
            >
              <BiTrash aria-hidden='true' />
            </Button>
          </span>
        )}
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
  const [rowsPerPage, setRowsPerPage] = useState(DEFAULT_PER_PAGE);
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

  // Update/delete operate on the row's own columns; the id is immutable.
  // Non-string column values (JSON blobs) round-trip through
  // JSON.parse so their stored type survives the edit.
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const openEdit = (row) => {
    const values = {};
    for (const column of columns) {
      if (column === idColumn) continue;
      const original = row[column];
      values[column] =
        original !== null &&
        original !== undefined &&
        typeof original !== "string"
          ? JSON.stringify(original)
          : (original ?? "");
    }
    setActionError(null);
    setDraft(values);
    setEditing(row);
  };

  const saveRow = async () => {
    if (!editing) return;
    setSaving(true);
    setActionError(null);
    const nextRow = { ...editing };
    for (const column of columns) {
      if (column === idColumn) continue;
      const original = editing[column];
      const text = draft[column] ?? "";
      if (
        original !== null &&
        original !== undefined &&
        typeof original !== "string"
      ) {
        try {
          nextRow[column] = JSON.parse(text);
        } catch {
          setActionError(t("admin.corpus.saveFailed"));
          setSaving(false);
          return;
        }
      } else {
        nextRow[column] = text;
      }
    }
    try {
      await fetchAdminResource("corpus/row", {
        method: "PUT",
        body: { table: activeTable, row: nextRow },
      });
      setEditing(null);
      rows.refresh();
    } catch (cause) {
      setActionError(cause?.message || t("admin.corpus.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const deleteRow = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError(null);
    try {
      const id = deleteTarget[idColumn];
      await fetchAdminResource(
        `corpus/row?table=${encodeURIComponent(activeTable)}&id=${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      setDeleteTarget(null);
      rows.refresh();
    } catch (cause) {
      setActionError(cause?.message || t("admin.corpus.saveFailed"));
    } finally {
      setDeleting(false);
    }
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
  const totalPages = Math.max(1, Math.ceil(rowList.length / rowsPerPage));
  const safePage = Math.min(page, totalPages);
  const visibleRows = rowList.slice(
    (safePage - 1) * rowsPerPage,
    safePage * rowsPerPage,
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
          <PaginationCluster
            testId='corpus-pagination'
            ariaLabel={t("admin.corpus.pageInfo", {
              page: safePage,
              total: totalPages,
            })}
            page={safePage}
            pages={totalPages}
            onPage={(next) => {
              setPage(next);
            }}
            totalText={t("global.total", { total: rowList.length })}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(next) => {
              setRowsPerPage(next);
              setPage(1);
            }}
          />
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
                        {Math.round(match.score * 100)}%
                      </td>
                      <td className='px-3 py-2'>
                        <Badge variant='outline'>{match.table}</Badge>
                      </td>
                      <td className='px-3 py-2 font-medium' title={match.id}>
                        {match.title}
                      </td>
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
          <div className='space-y-3 m-2' data-testid='corpus-rows-list'>
            {visibleRows.map((row, index) => (
              <RowCard
                key={row[idColumn] ?? index}
                row={row}
                columns={columns}
                idColumn={idColumn}
                onEdit={
                  typeof row[idColumn] === "string"
                    ? () => openEdit(row)
                    : undefined
                }
                onDelete={
                  typeof row[idColumn] === "string"
                    ? () => setDeleteTarget(row)
                    : undefined
                }
              />
            ))}
          </div>
        </>
      )}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className='max-h-[85vh] overflow-y-auto'>
          <DialogHeader>
            <DialogTitle>{t("admin.corpus.edit")}</DialogTitle>
            <DialogDescription className='font-mono text-xs break-all'>
              {editing?.[idColumn]}
            </DialogDescription>
          </DialogHeader>
          <div className='space-y-3'>
            {columns
              .filter((column) => column !== idColumn)
              .map((column) => {
                const original = editing?.[column];
                const isJson =
                  original !== null &&
                  original !== undefined &&
                  typeof original !== "string";
                const long = (draft[column] ?? "").length > 60;
                return (
                  <label
                    key={column}
                    className='flex flex-col gap-1 text-sm text-muted-foreground'
                  >
                    {column}
                    {long || isJson ? (
                      <textarea
                        data-testid={`corpus-edit-${column}`}
                        className='rounded-md border bg-transparent px-3 py-2 text-sm text-foreground font-mono min-h-24'
                        value={draft[column] ?? ""}
                        onChange={(e) =>
                          setDraft((current) => ({
                            ...current,
                            [column]: e.target.value,
                          }))
                        }
                      />
                    ) : (
                      <input
                        data-testid={`corpus-edit-${column}`}
                        className='rounded-md border bg-transparent px-3 py-2 text-sm text-foreground'
                        value={draft[column] ?? ""}
                        onChange={(e) =>
                          setDraft((current) => ({
                            ...current,
                            [column]: e.target.value,
                          }))
                        }
                      />
                    )}
                  </label>
                );
              })}
          </div>
          {actionError && (
            <p
              data-testid='corpus-action-error'
              className='text-sm text-destructive'
            >
              {actionError}
            </p>
          )}
          <DialogFooter>
            <Button variant='outline' onClick={() => setEditing(null)}>
              {t("global.cancel")}
            </Button>
            <Button
              data-testid='corpus-save'
              variant='secondary'
              onClick={saveRow}
              disabled={saving}
            >
              {t("admin.corpus.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("admin.corpus.deleteConfirmTitle")}</DialogTitle>
            <DialogDescription>
              {t("admin.corpus.deleteConfirm", {
                title:
                  (typeof deleteTarget?.title === "string" &&
                    deleteTarget.title) ||
                  deleteTarget?.[idColumn] ||
                  "",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setDeleteTarget(null)}>
              {t("global.cancel")}
            </Button>
            <Button
              data-testid='corpus-delete-confirm'
              variant='warning'
              onClick={deleteRow}
              disabled={deleting}
            >
              {t("admin.corpus.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
