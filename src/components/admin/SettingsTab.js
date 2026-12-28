"use client";
import { useState, useMemo, useEffect } from "react";
import { useSettings } from "../../lib/useSettings";
import { useTranslation } from "react-i18next";
import { useDebounceEffect } from "ahooks";
import { Select, SelectItem } from "../ui/select";
import EmptyState from "../EmptyState";
import { AdminToolbar } from "./TabStates";

/**
 * Read-only settings table with search and pagination. First tab of the
 * admin hub; extracted unchanged from the former /settings page.
 * @returns {JSX.Element} The rendered settings tab.
 */
export default function SettingsTab() {
  const { settings } = useSettings();
  const { t } = useTranslation();
  const [rowsPerPage, setRowsPerPage] = useState(5);
  const [page, setPage] = useState(1);
  const [filterValue, setFilterValue] = useState("");

  const [debouncedFilterValue, setDebouncedFilterValue] = useState("");

  useDebounceEffect(
    () => {
      setDebouncedFilterValue(filterValue);
    },
    [filterValue],
    { wait: 500 },
  );

  const filterItems = useMemo(() => {
    if (!debouncedFilterValue) return settings || [];
    const keyword = debouncedFilterValue.toLowerCase();
    return (settings || []).filter(
      (item) =>
        (item.name || "").toLowerCase().includes(keyword) ||
        (item.value || "").toLowerCase().includes(keyword),
    );
  }, [debouncedFilterValue, settings]);

  const pages = Math.ceil(filterItems.length / rowsPerPage) || 1;

  useEffect(() => {
    if (page < 1) setPage(1);
    if (page > pages) setPage(pages);
  }, [page, pages]);

  const items = useMemo(() => {
    const start = (page - 1) * rowsPerPage;
    const end = start + rowsPerPage;
    return filterItems.slice(start, end);
  }, [page, filterItems, rowsPerPage]);

  return (
    <div className='min-h-max' data-testid='settings-tab'>
      <AdminToolbar
        query={filterValue}
        onQueryChange={setFilterValue}
        countText={t("global.total", { total: (settings || []).length })}
        page={page}
        pages={pages}
        onPage={setPage}
        extra={
          <label className='flex items-center text-sm text-muted-foreground'>
            {t("global.rows_per_page")}:
            <Select
              className='w-24 ms-2'
              selectedKeys={[String(rowsPerPage)]}
              onSelectionChange={(selection) => {
                const next = [...selection][0];
                if (next) {
                  setRowsPerPage(Number(next));
                  setPage(1);
                }
              }}
            >
              <SelectItem value='5'>5</SelectItem>
              <SelectItem value='10'>10</SelectItem>
              <SelectItem value='15'>15</SelectItem>
            </Select>
          </label>
        }
      />

      <div
        className='hidden lg:block overflow-x-auto rounded-xl glass shadow-sm m-2'
        data-testid='settings-table-card'
      >
        <table
          data-testid='table'
          aria-label={t("settings.table_aria_label", {
            defaultValue: "Settings",
          })}
          className='w-full text-left text-sm'
        >
          <thead className='bg-muted/60'>
            <tr>
              <th className='p-3 font-medium text-muted-foreground'>
                {t("column.title.key")}
              </th>
              <th className='p-3 font-medium text-muted-foreground'>
                {t("column.title.value")}
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.key ?? item.name}
                className='border-t border-border/40 odd:bg-muted/30 hover:bg-accent/20 transition-colors duration-fast ease-out'
              >
                <td className='p-3 font-mono text-xs align-top text-foreground/90'>
                  {item.name}
                </td>
                <td className='p-3 align-top break-words'>{item.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && (
          <div className='p-6'>
            <EmptyState message={t("global.empty")} />
          </div>
        )}
      </div>

      <div className='lg:hidden space-y-3 m-2'>
        {items.map((item) => (
          <div
            key={item.key ?? item.name}
            className='rounded-xl glass p-4 shadow-sm space-y-2'
          >
            <div className='font-mono text-xs text-muted-foreground break-all'>
              {item.name}
            </div>
            <div className='text-sm break-words'>{item.value}</div>
          </div>
        ))}
        {items.length === 0 && (
          <div className='rounded-xl glass p-8 text-center'>
            <EmptyState message={t("global.empty")} />
          </div>
        )}
      </div>
    </div>
  );
}
