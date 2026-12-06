"use client";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDebounceEffect } from "ahooks";
import { BiArrowBack, BiSearch } from "react-icons/bi";
import Button from "../ui/button";
import Input from "../ui/input";
import { formatFileSize } from "../../lib/format";
import { useAdminResource } from "../../lib/useAdminResource";
import { TabError, TabLoading } from "./TabStates";

/**
 * File table for one project. Remounted (keyed) per project so the
 * resource hook's mount-time fetch fires on every drill-in.
 * @param {Object} props
 * @param {string} props.projectId - Project id segment.
 * @param {string} props.word - Debounced search filter for paths.
 * @returns {JSX.Element}
 */
function ProjectFiles({ projectId, word }) {
  const { t } = useTranslation();
  const files = useAdminResource(
    `projects/${encodeURIComponent(projectId)}/files`,
  );

  const filteredFiles = useMemo(
    () =>
      files.items.filter((item) =>
        word ? (item.path || "").toLowerCase().includes(word) : true,
      ),
    [files.items, word],
  );

  if (files.error) {
    return <TabError message={files.error.message} onRetry={files.refresh} />;
  }
  if (files.loading && files.items.length === 0) {
    return <TabLoading rows={4} />;
  }

  return (
    <>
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
            {filteredFiles.map((item) => (
              <tr
                key={item.path}
                data-testid='projects-row'
                className='odd:bg-muted/40 hover:bg-accent/20 transition-all duration-fast ease-out'
              >
                <td className='p-3 break-all'>{item.path}</td>
                <td className='p-3 whitespace-nowrap'>
                  {formatFileSize(item.size)}
                </td>
                <td className='p-3 text-sm font-mono'>{item.media_type}</td>
              </tr>
            ))}
            {filteredFiles.length === 0 && (
              <tr>
                <td className='p-3' colSpan={3}>
                  {t("admin.projects.empty_files")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className='lg:hidden space-y-4 m-2'>
        {filteredFiles.map((item) => (
          <div key={item.path} className='rounded-xl glass p-4 shadow-sm'>
            <div className='text-lg break-all'>{item.path}</div>
            <div className='text-sm text-muted-foreground mt-1'>
              {formatFileSize(item.size)} · {item.media_type}
            </div>
          </div>
        ))}
        {filteredFiles.length === 0 && (
          <div className='rounded-xl glass p-8 text-center'>
            <p className='text-muted-foreground'>
              {t("admin.projects.empty_files")}
            </p>
          </div>
        )}
      </div>

      <div className='mt-4 flex flex-wrap items-center gap-2 justify-center'>
        {files.loading && files.items.length > 0 && (
          <span className='text-sm text-muted-foreground'>
            {t("global.loading", { defaultValue: "Loading..." })}
          </span>
        )}
        {files.hasMore && !files.loading && (
          <Button
            data-testid='load-more'
            variant='outline'
            size='sm'
            onClick={files.loadMore}
          >
            {t("admin.load_more")}
          </Button>
        )}
      </div>
    </>
  );
}

/**
 * Projects tab: master list of project ids with a drill-in file table.
 * @returns {JSX.Element} The rendered projects tab.
 */
export default function ProjectsTab() {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(null);
  const [filterValue, setFilterValue] = useState("");
  const [debouncedFilter, setDebouncedFilter] = useState("");

  const projects = useAdminResource("projects");

  useDebounceEffect(
    () => {
      setDebouncedFilter(filterValue);
    },
    [filterValue],
    { wait: 500 },
  );

  const word = debouncedFilter.trim().toLowerCase();
  const filteredProjects = useMemo(
    () =>
      projects.items.filter((item) =>
        word ? (item.id || "").toLowerCase().includes(word) : true,
      ),
    [projects.items, word],
  );

  return (
    <div className='min-h-max' data-testid='projects-tab'>
      <div className='lg:inline-flex flex-wrap justify-center gap-8 items-center m-1'>
        {selected && (
          <Button
            data-testid='projects-back'
            variant='outline'
            size='sm'
            onClick={() => {
              setSelected(null);
              setFilterValue("");
            }}
          >
            <BiArrowBack aria-hidden='true' /> {t("admin.projects.back")}
          </Button>
        )}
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
          {selected
            ? t("admin.projects.files_for", { id: selected })
            : t("global.total", { total: filteredProjects.length })}
        </span>
      </div>

      {selected ? (
        <ProjectFiles key={selected} projectId={selected} word={word} />
      ) : projects.error ? (
        <TabError message={projects.error.message} onRetry={projects.refresh} />
      ) : projects.loading && projects.items.length === 0 ? (
        <TabLoading rows={4} />
      ) : (
        <>
          <div className='hidden lg:block overflow-x-auto rounded-md border m-2'>
            <table
              data-testid='table'
              className='w-full text-left min-h-max text-lg'
            >
              <thead className='bg-muted'>
                <tr>
                  <th className='p-3 text-lg font-semibold'>
                    {t("admin.column.id")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredProjects.map((item) => (
                  <tr
                    key={item.id}
                    data-testid='projects-row'
                    className='odd:bg-muted/40 hover:bg-accent/20 transition-all duration-fast ease-out'
                  >
                    <td className='p-3'>
                      <button
                        type='button'
                        data-testid='project-link'
                        className='cursor-pointer hover:text-primary text-left w-full'
                        onClick={() => setSelected(item.id)}
                      >
                        {item.id}
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredProjects.length === 0 && (
                  <tr>
                    <td className='p-3'>{t("admin.projects.empty")}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className='lg:hidden space-y-4 m-2'>
            {filteredProjects.map((item) => (
              <div key={item.id} className='rounded-xl glass p-4 shadow-sm'>
                <button
                  type='button'
                  data-testid='project-link'
                  className='text-lg cursor-pointer hover:text-primary text-left'
                  onClick={() => setSelected(item.id)}
                >
                  {item.id}
                </button>
              </div>
            ))}
            {filteredProjects.length === 0 && (
              <div className='rounded-xl glass p-8 text-center'>
                <p className='text-muted-foreground'>
                  {t("admin.projects.empty")}
                </p>
              </div>
            )}
          </div>

          <div className='mt-4 flex flex-wrap items-center gap-2 justify-center'>
            {projects.loading && projects.items.length > 0 && (
              <span className='text-sm text-muted-foreground'>
                {t("global.loading", { defaultValue: "Loading..." })}
              </span>
            )}
            {projects.hasMore && !projects.loading && (
              <Button
                data-testid='load-more'
                variant='outline'
                size='sm'
                onClick={projects.loadMore}
              >
                {t("admin.load_more")}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
