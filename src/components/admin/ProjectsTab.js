"use client";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDebounceEffect } from "ahooks";
import { BiArrowBack } from "react-icons/bi";
import Button from "../ui/button";
import EmptyState from "../EmptyState";
import { useAdminResource } from "../../lib/useAdminResource";
import { formatUnixTime } from "../../lib/format";
import FileBrowser from "./FileBrowser";
import { AdminToolbar, TabError, TabLoading } from "./TabStates";

/**
 * File browser for one project. Remounted (keyed) per project so the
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

  // FileTree sorts displayed files newest-first (path tiebreak).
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
      {filteredFiles.length > 0 ? (
        <FileBrowser items={filteredFiles} project={projectId} />
      ) : (
        <div className='rounded-xl glass p-8 text-center m-2'>
          <p className='text-muted-foreground'>
            {t("admin.projects.empty_files")}
          </p>
        </div>
      )}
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

const PROJECTS_PER_PAGE_OPTIONS = [5, 10, 20, 50];

/**
 * Projects tab: master list of project ids; drilling in shows the
 * project's file tree with an inline preview of the selected file.
 * @returns {JSX.Element} The rendered projects tab.
 */
export default function ProjectsTab() {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(null);
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(20);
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
      projects.items
        .filter((item) =>
          word && !selected
            ? (item.id || "").toLowerCase().includes(word)
            : true,
        )
        .sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0)),
    [projects.items, word, selected],
  );

  const pages = Math.max(1, Math.ceil(filteredProjects.length / rowsPerPage));
  const safePage = Math.min(page, pages);
  const visibleProjects = selected
    ? filteredProjects
    : filteredProjects.slice(
        (safePage - 1) * rowsPerPage,
        safePage * rowsPerPage,
      );

  return (
    <div className='min-h-max' data-testid='projects-tab'>
      <AdminToolbar
        query={filterValue}
        onQueryChange={(next) => {
          setFilterValue(next);
          setPage(1);
        }}
        countText={
          selected
            ? t("admin.projects.files_for", { id: selected })
            : t("global.total", { total: filteredProjects.length })
        }
        page={safePage}
        pages={pages}
        onPage={(next) => {
          setPage(next);
        }}
        rowsPerPage={rowsPerPage}
        onRowsPerPageChange={(next) => {
          setRowsPerPage(next);
          setPage(1);
        }}
        rowsPerPageOptions={PROJECTS_PER_PAGE_OPTIONS}
        extra={
          selected ? (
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
          ) : null
        }
      />

      {selected ? (
        <ProjectFiles key={selected} projectId={selected} word={word} />
      ) : projects.error ? (
        <TabError message={projects.error.message} onRetry={projects.refresh} />
      ) : projects.loading && projects.items.length === 0 ? (
        <TabLoading rows={4} />
      ) : (
        <>
          <div className='grid gap-3 m-2 sm:grid-cols-2 xl:grid-cols-3'>
            {visibleProjects.map((item) => (
              <button
                key={item.id}
                type='button'
                data-testid='projects-row'
                className='rounded-xl glass p-4 shadow-sm text-left transition-all duration-fast ease-out hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
                onClick={() => setSelected(item.id)}
              >
                <span
                  data-testid='project-link'
                  className='block text-base font-medium break-all'
                >
                  {item.id}
                </span>
                <span
                  data-testid='project-updated'
                  className='mt-1 block text-xs text-muted-foreground'
                >
                  {t("admin.column.updated")} {formatUnixTime(item.updated_at)}
                </span>
              </button>
            ))}
          </div>
          {visibleProjects.length === 0 && (
            <div className='m-2'>
              <EmptyState message={t("admin.projects.empty")} />
            </div>
          )}
          <div className='mt-2 flex flex-wrap items-center gap-2 justify-center'>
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
                onClick={() => {
                  projects.loadMore();
                  setPage(1);
                }}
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
