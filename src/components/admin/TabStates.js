"use client";
import { useTranslation } from "react-i18next";
import Skeleton from "../ui/skeleton";
import Button from "../ui/button";
import { BiErrorCircle } from "react-icons/bi";
import Input from "../ui/input";
import { BiSearch } from "react-icons/bi";

/**
 * Toolbar card shared by admin tabs: search input, total counter and
 * prev/next pagination in one glass card, matching the Corpus/Backlog
 * section styling.
 * @param {Object} props
 * @param {string} props.query - Search filter value.
 * @param {Function} props.onQueryChange - Search change handler.
 * @param {string} props.countText - Localized total/status line.
 * @param {number} [props.page] - Current page (1-based). Omit to hide
 *   pagination entirely (filter-only tabs).
 * @param {number} [props.pages] - Total page count (>= 1).
 * @param {Function} [props.onPage] - setPage handler receiving the next page.
 * @param {JSX.Element} [props.extra] - Extra controls after the counter.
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
  extra,
  placeholder,
}) => {
  const { t } = useTranslation();
  return (
    <div className='rounded-xl glass p-4 shadow-sm m-2'>
      <div className='flex flex-wrap items-end gap-4'>
        <Input
          isClearable
          className='w-72'
          placeholder={t(placeholder || "global.search")}
          startContent={<BiSearch aria-hidden='true' />}
          value={query}
          onClear={() => onQueryChange("")}
          onChange={(e) => onQueryChange(e.target.value)}
        />
        <span className='text-sm text-muted-foreground'>{countText}</span>
        {extra}
        {page === undefined ? null : (
          <div
            data-testid='pagination'
            className='flex items-center gap-2 ms-auto'
          >
            <Button
              data-testid='prev-page'
              variant='outline'
              size='sm'
              onClick={() => onPage(Math.max(1, page - 1))}
              disabled={page <= 1}
            >
              {t("global.prev")}
            </Button>
            <span className='text-sm'>
              {t("global.page")} <span data-testid='current-page'>{page}</span>{" "}
              / <span data-testid='total-pages'>{pages}</span>
            </span>
            <Button
              data-testid='next-page'
              variant='outline'
              size='sm'
              onClick={() => onPage(Math.min(pages, page + 1))}
              disabled={page >= pages}
            >
              {t("global.next")}
            </Button>
          </div>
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
