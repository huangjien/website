"use client";
import { useTranslation } from "react-i18next";
import Skeleton from "../ui/skeleton";
import Button from "../ui/button";
import { BiErrorCircle } from "react-icons/bi";
import Input from "../ui/input";
import { BiSearch } from "react-icons/bi";
import { Select, SelectItem } from "../ui/select";

/**
 * One-line pagination cluster: rows-per-page select, total count, then
 * icon-button prev / page x/y / icon-button next aligned on the end side.
 * Shared by AdminToolbar and the Corpus tab controls row.
 * @param {Object} props
 * @param {number} props.page - Current page (1-based).
 * @param {number} props.pages - Total page count (>= 1).
 * @param {Function} props.onPage - setPage handler receiving the next page.
 * @param {string} [props.totalText] - Localized total line shown before the
 *   controls.
 * @param {number} [props.rowsPerPage] - Current rows-per-page value. Omit to
 *   hide the rows-per-page select.
 * @param {Function} [props.onRowsPerPageChange] - Handler receiving the next
 *   rows-per-page value.
 * @param {number[]} [props.rowsPerPageOptions=[5, 10, 20, 50]] - Select
 *   choices.
 * @param {string} [props.testId='pagination'] - Wrapper test id.
 * @param {string} [props.ariaLabel] - Accessible name for the nav landmark.
 * @returns {JSX.Element} The rendered cluster.
 */
export const PaginationCluster = ({
  page,
  pages,
  onPage,
  totalText,
  rowsPerPage,
  onRowsPerPageChange,
  rowsPerPageOptions = [5, 10, 20, 50],
  testId = "pagination",
  ariaLabel,
}) => {
  const { t } = useTranslation();
  return (
    <nav
      data-testid={testId}
      aria-label={ariaLabel}
      className='flex flex-wrap items-center gap-3 ms-auto'
    >
      {rowsPerPage === undefined ? null : (
        <label className='flex items-center text-sm text-muted-foreground'>
          {t("global.rows_per_page")}:
          <Select
            className='w-20 ms-2'
            selectedKeys={[String(rowsPerPage)]}
            onSelectionChange={(selection) => {
              const next = [...selection][0];
              if (next) onRowsPerPageChange(Number(next));
            }}
          >
            {rowsPerPageOptions.map((option) => (
              <SelectItem key={option} value={String(option)}>
                {option}
              </SelectItem>
            ))}
          </Select>
        </label>
      )}
      {totalText ? (
        <span className='text-sm text-muted-foreground'>{totalText}</span>
      ) : null}
      <span className='flex items-center gap-2'>
        <Button
          data-testid='prev-page'
          variant='outline'
          size='icon'
          onClick={() => onPage(Math.max(1, page - 1))}
          disabled={page <= 1}
          aria-label={t("global.prev")}
        >
          ‹
        </Button>
        <span className='text-sm'>
          {t("global.page")} <span data-testid='current-page'>{page}</span> /{" "}
          <span data-testid='total-pages'>{pages}</span>
        </span>
        <Button
          data-testid='next-page'
          variant='outline'
          size='icon'
          onClick={() => onPage(Math.min(pages, page + 1))}
          disabled={page >= pages}
          aria-label={t("global.next")}
        >
          ›
        </Button>
      </span>
    </nav>
  );
};

/**
 * Toolbar card shared by admin tabs: search input, filters, then the
 * pagination cluster (rows per page, total, prev/next) on one aligned line.
 * @param {Object} props
 * @param {string} props.query - Search filter value.
 * @param {Function} props.onQueryChange - Search change handler.
 * @param {string} props.countText - Localized total/status line.
 * @param {number} [props.page] - Current page (1-based). Omit to hide
 *   pagination entirely (filter-only tabs).
 * @param {number} [props.pages] - Total page count (>= 1).
 * @param {Function} [props.onPage] - setPage handler receiving the next page.
 * @param {number} [props.rowsPerPage] - Rows-per-page value for the select.
 * @param {Function} [props.onRowsPerPageChange] - Rows-per-page handler.
 * @param {number[]} [props.rowsPerPageOptions] - Choices forwarded to the
 *   cluster's select.
 * @param {JSX.Element} [props.extra] - Extra controls before the cluster.
 * @param {string} [props.placeholder] - Search placeholder key override.
 * @returns {JSX.Element} The rendered toolbar.
 */
export const AdminToolbar = ({
  query,
  onQueryChange,
  countText,
  page,
  pages,
  onPage,
  rowsPerPage,
  onRowsPerPageChange,
  rowsPerPageOptions,
  extra,
  placeholder,
}) => {
  const { t } = useTranslation();
  return (
    <div className='rounded-xl glass p-4 shadow-sm m-2'>
      <div className='flex flex-wrap items-center gap-4'>
        <Input
          isClearable
          className='w-72'
          placeholder={t(placeholder || "global.search")}
          startContent={<BiSearch aria-hidden='true' />}
          value={query}
          onClear={() => onQueryChange("")}
          onChange={(e) => onQueryChange(e.target.value)}
        />
        {extra}
        {page === undefined ? (
          <span className='text-sm text-muted-foreground'>{countText}</span>
        ) : (
          <PaginationCluster
            ariaLabel={countText}
            onPage={onPage}
            page={page}
            pages={pages}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={onRowsPerPageChange}
            rowsPerPageOptions={rowsPerPageOptions}
            totalText={countText}
          />
        )}
      </div>
    </div>
  );
};

/**
 * Loading placeholder rows shared by admin tabs.
 * @param {Object} props
 * @param {number} [props.rows=3] - Number of skeleton rows.
 * @returns {JSX.Element}
 */
export const TabLoading = ({ rows = 3 }) => (
  <div data-testid='tab-loading' className='space-y-2 m-2'>
    {Array.from({ length: rows }).map((_, index) => (
      <Skeleton key={index} height='h-10' />
    ))}
  </div>
);

/**
 * Inline error card with a retry action, shared by admin tabs.
 * @param {Object} props
 * @param {string} props.message - Error message to display.
 * @param {Function} [props.onRetry] - Retry callback.
 * @returns {JSX.Element}
 */
export const TabError = ({ message, onRetry }) => {
  const { t } = useTranslation();
  return (
    <div
      data-testid='tab-error'
      className='rounded-xl glass p-6 text-center space-y-3 m-2'
    >
      <div className='flex items-center justify-center gap-2 text-foreground'>
        <BiErrorCircle size='1.4em' aria-hidden='true' />
        <p>{message || t("admin.error")}</p>
      </div>
      {onRetry && (
        <Button variant='outline' size='sm' onClick={onRetry}>
          {t("admin.retry")}
        </Button>
      )}
    </div>
  );
};
