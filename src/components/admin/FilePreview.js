"use client";
import { useTranslation } from "react-i18next";
import { useRequest } from "ahooks";
import { BiDownload } from "react-icons/bi";
import { formatFileSize } from "../../lib/format";
import { MarkdownContent } from "../MarkdownContent";
import { TabError, TabLoading } from "./TabStates";

const TEXT_LIMIT = 1024 * 1024;

/**
 * Build the proxy URL for one file.
 * @param {string} path - File path within the namespace.
 * @param {string|null} [project] - Project id (null = assets namespace).
 * @returns {string} Same-origin URL.
 */
export const filePreviewUrl = (path, project = null) => {
  const params = new URLSearchParams({ path });
  if (project) {
    params.set("project", project);
  }
  return `/api/data-api/file?${params.toString()}`;
};

const isTextual = (mediaType) =>
  typeof mediaType === "string" &&
  (mediaType.startsWith("text/") ||
    mediaType.includes("json") ||
    mediaType.includes("yaml") ||
    mediaType.includes("javascript") ||
    mediaType === "application/x-subrip" ||
    mediaType === "text/vtt");

const MARKDOWN_PATH = /\.(md|markdown)$/i;

const isMarkdown = (mediaType, path) =>
  mediaType === "text/markdown" ||
  (typeof path === "string" && MARKDOWN_PATH.test(path));

export const previewKind = (mediaType, path = "") => {
  if (isMarkdown(mediaType, path)) {
    return "markdown";
  }
  if (typeof mediaType !== "string") {
    return "raw";
  }
  if (mediaType.startsWith("image/")) {
    return "image";
  }
  if (mediaType.startsWith("audio/")) {
    return "audio";
  }
  if (mediaType.startsWith("video/")) {
    return "video";
  }
  return isTextual(mediaType) ? "text" : "raw";
};

const fetchText = async (url) => {
  const response = await fetch(url);
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      data?.error || `Request failed with status ${response.status}`,
    );
  }
  return response.text();
};

/**
 * Right-hand preview panel: renders text, images, audio and video
 * inline; anything else falls back to a raw download link.
 * @param {Object} props
 * @param {{path: string, media_type?: string, size?: number}|null} props.file
 * @param {string|null} [props.project] - Project id (null = assets).
 * @returns {JSX.Element}
 */
export default function FilePreview({ file, project = null }) {
  const { t } = useTranslation();

  const url = file ? filePreviewUrl(file.path, project) : null;
  const kind = file ? previewKind(file.media_type, file.path) : "raw";
  const isTextualKind = kind === "text" || kind === "markdown";

  const textRequest = useRequest(
    async () => (isTextualKind && url ? fetchText(url) : null),
    {
      refreshDeps: [url],
      cacheKey: `admin-preview-${project ?? "assets"}-${file?.path}`,
    },
  );

  if (!file) {
    return (
      <div
        data-testid='preview-empty'
        className='flex min-h-[16rem] items-center justify-center text-sm text-muted-foreground'
      >
        {t("admin.preview.empty")}
      </div>
    );
  }

  const truncated =
    isTextualKind && typeof textRequest.data === "string"
      ? textRequest.data.length >= TEXT_LIMIT
      : false;

  return (
    <div data-testid='file-preview' className='space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='min-w-0'>
          <p className='text-sm font-semibold text-foreground break-all'>
            {file.path}
          </p>
          <p className='text-xs text-muted-foreground'>
            {formatFileSize(file.size)} · {file.media_type || "unknown"}
          </p>
        </div>
        <a
          href={url}
          target='_blank'
          rel='noopener noreferrer'
          className='inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent/40 hover:text-accent-foreground transition-colors'
        >
          <BiDownload size='1em' aria-hidden='true' />
          {t("admin.preview.open_raw")}
        </a>
      </div>

      {isTextualKind &&
        (textRequest.loading && !textRequest.data ? (
          <TabLoading rows={3} />
        ) : textRequest.error ? (
          <TabError
            message={textRequest.error.message}
            onRetry={textRequest.refresh}
          />
        ) : (
          <div className='space-y-2'>
            {kind === "markdown" ? (
              <div
                data-testid='preview-markdown'
                className='max-h-[65vh] overflow-auto rounded-md bg-muted/40 p-3'
              >
                <MarkdownContent className='prose prose-stone dark:prose-invert max-w-none prose-headings:text-foreground prose-p:text-muted-foreground prose-a:text-primary'>
                  {typeof textRequest.data === "string"
                    ? textRequest.data.slice(0, TEXT_LIMIT)
                    : ""}
                </MarkdownContent>
              </div>
            ) : (
              <pre
                data-testid='preview-text'
                className='max-h-[65vh] overflow-auto rounded-md bg-muted/60 p-3 text-xs leading-relaxed whitespace-pre-wrap break-all'
              >
                {typeof textRequest.data === "string"
                  ? textRequest.data.slice(0, TEXT_LIMIT)
                  : ""}
              </pre>
            )}
            {truncated && (
              <p className='text-xs text-muted-foreground'>
                {t("admin.preview.truncated")}
              </p>
            )}
          </div>
        ))}

      {kind === "image" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          data-testid='preview-image'
          src={url}
          alt={file.path}
          className='max-h-[65vh] w-auto max-w-full rounded-md object-contain'
        />
      )}

      {kind === "audio" && (
        <audio
          data-testid='preview-audio'
          controls
          src={url}
          className='w-full'
        />
      )}

      {kind === "video" && (
        <video
          data-testid='preview-video'
          controls
          src={url}
          className='max-h-[65vh] w-full rounded-md'
        />
      )}

      {kind === "raw" && (
        <div
          data-testid='preview-raw'
          className='flex min-h-[12rem] flex-col items-center justify-center gap-2 text-sm text-muted-foreground'
        >
          {t("admin.preview.unsupported")}
        </div>
      )}
    </div>
  );
}
