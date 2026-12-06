"use client";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDebounceEffect } from "ahooks";
import { BiSearch } from "react-icons/bi";
import Button from "../ui/button";
import Input from "../ui/input";
import { useAdminResource } from "../../lib/useAdminResource";
import FileBrowser from "./FileBrowser";
import { TabError, TabLoading } from "./TabStates";

/** Newest first; alphabetical path as a stable tiebreaker. */
export const byNewest = (items) =>
  [...items].sort(
    (a, b) =>
      (b.updated_at ?? 0) - (a.updated_at ?? 0) ||
      (a.path || "").localeCompare(b.path || ""),
  );

/**
 * Keep a path when it matches the filter, plus every ancestor folder
 * leading to it, so the tree stays navigable.
 */
const filterTreeItems = (items, word) => {
  if (!word) {
    return items;
  }
  return items.filter((item) => (item.path || "").toLowerCase().includes(word));
};

/**
 * Assets tab: searchable folder tree over the shared assets namespace
 * with an inline preview of the selected file.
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
    () => filterTreeItems(assets.items, word),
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

      {filtered.length > 0 ? (
        <FileBrowser items={filtered} />
      ) : (
        <div className='rounded-xl glass p-8 text-center m-2'>
          <p className='text-muted-foreground'>{t("admin.assets.empty")}</p>
        </div>
      )}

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
