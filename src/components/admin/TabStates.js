"use client";
import { useTranslation } from "react-i18next";
import Skeleton from "../ui/skeleton";
import Button from "../ui/button";
import { BiErrorCircle } from "react-icons/bi";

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
