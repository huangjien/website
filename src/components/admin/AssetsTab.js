"use client";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDebounceEffect } from "ahooks";
import { BiSearch } from "react-icons/bi";
import Button from "../ui/button";
import Input from "../ui/input";
import { formatFileSize } from "../../lib/format";
import { useAdminResource } from "../../lib/useAdminResource";
import { TabError, TabLoading } from "./TabStates";

/**
 * Assets tab: flat, searchable list of the shared assets namespace.
 * @returns {JSX.Element} The rendered assets tab.
 */
export default function AssetsTab() {
  const { t } = useTranslation();
  const [filterValue, setFilterValue] = useState("");
  const [debouncedFilter, setDebouncedFilter] = useState("");

  const assets = useAdminResource("assets");

  useDebounceEffect(
    () => {
      setDebouncedFilter(filterValue);
    },
    [filterValue],
    { wait: 500 },
  );

  const word = debouncedFilter.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      assets.items.filter((item) =>
        word ? (item.path || "").toLowerCase().includes(word) : true,
      ),
    [assets.items, word],
  );

  if (assets.error) {
    return <TabError message={assets.error.message} onRetry={assets.refresh} />;
  }
  if (assets.loading && assets.items.length === 0) {
    return <TabLoading rows={4} />;
  }

  return (
    <div className='min-h-max' data-testid='assets-tab'>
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
        <span className='text-muted-foreground text-sm'>
          {t("global.total", { total: filtered.length })}
        </span>
      </div>

      <div className='hidden lg:block overflow-x-auto rounded-md border m-2'>
        <table
          data-testid='table'
          className='w-full text-left min-h-max text-lg'
        >
          <thead className='bg-muted'>
            <tr>
              <th className='p-3 text-lg font-semibold'>
                {t("admin.column.path")}
              </th>
              <th className='p-3 text-lg font-semibold'>
                {t("admin.column.size")}
              </th>
              <th className='p-3 text-lg font-semibold'>
                {t("admin.column.media_type")}
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr
                key={item.path}
                data-testid='assets-row'
                className='odd:bg-muted/40 hover:bg-accent/20 transition-all duration-fast ease-out'
              >
                <td className='p-3 break-all'>{item.path}</td>
                <td className='p-3 whitespace-nowrap'>
                  {formatFileSize(item.size)}
                </td>
                <td className='p-3 text-sm font-mono'>{item.media_type}</td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td className='p-3' colSpan={3}>
                  {t("admin.assets.empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className='lg:hidden space-y-4 m-2'>
        {filtered.map((item) => (
          <div key={item.path} className='rounded-xl glass p-4 shadow-sm'>
            <div className='text-lg break-all'>{item.path}</div>
            <div className='text-sm text-muted-foreground mt-1'>
              {formatFileSize(item.size)} · {item.media_type}
            </div>
          </div>
        ))}
      </div>

      <div className='mt-4 flex flex-wrap items-center gap-2 justify-center'>
        {assets.loading && assets.items.length > 0 && (
          <span className='text-sm text-muted-foreground'>
            {t("global.loading", { defaultValue: "Loading..." })}
          </span>
        )}
        {assets.hasMore && !assets.loading && (
          <Button
            data-testid='load-more'
            variant='outline'
            size='sm'
            onClick={assets.loadMore}
          >
            {t("admin.load_more")}
          </Button>
        )}
      </div>
    </div>
  );
}
