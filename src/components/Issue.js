import React from "react";
import { MdCheck, MdContentCopy } from "react-icons/md";
import { BiLink } from "react-icons/bi";
import Link from "next/link";
import * as Accordion from "./ui/accordion";
import Badge from "./ui/badge";
import Button from "./ui/button";
import { useTranslation } from "react-i18next";
import dynamic from "next/dynamic";
import { sanitizeMarkdown } from "../lib/markdown-utils";
import { getArticleKey } from "../lib/articleKey";
const MarkdownContent = dynamic(() =>
  import("./MarkdownContent").then((module) => module.MarkdownContent),
);
const ArticleComments = dynamic(() =>
  import("./ArticleComments").then((module) => module.ArticleComments),
);

export const Issue = React.memo(function Issue({
  issue,
  open,
  onOpenChange,
  loadingBody,
  onRetryBody,
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = React.useState(false);
  const copyTimer = React.useRef(null);

  React.useEffect(() => () => clearTimeout(copyTimer.current), []);

  if (!issue) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(issue.body ?? "");
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (insecure context or denied permission);
      // keep the previous state rather than faking success.
    }
  };

  const commentsData = Array.isArray(issue.commentsData)
    ? issue.commentsData
    : [];
  const itemValue = getArticleKey(issue);
  const isControlled = typeof open === "boolean";

  const subtitleText =
    (issue.created_at === issue.updated_at
      ? ""
      : t("issue.last_update") + ": " + issue.updated_at.toString()) +
    " " +
    t("issue.created") +
    ": " +
    issue.created_at.toString();

  return (
    <Accordion.Root
      className='w-full'
      type='single'
      collapsible
      data-testid='accordion'
      value={isControlled ? (open ? itemValue : "") : undefined}
      onValueChange={onOpenChange}
    >
      <Accordion.Item
        value={itemValue}
        data-testid='accordion-item'
        aria-label={issue.title}
        className='transition-all duration-normal ease-out hover:shadow-glass rounded-2xl glass-card overflow-hidden'
      >
        <Accordion.Header>
          <Accordion.Trigger className='group w-full text-left px-6 py-5 hover:bg-[hsla(var(--glass-bg-hover))] transition-colors duration-normal ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'>
            <div className='flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 w-full'>
              <div className='flex-1 min-w-0'>
                <h2 className='display font-medium text-xl sm:text-2xl select-text pr-4 text-foreground'>
                  {issue.title}
                </h2>
                <span className='text-xs text-muted-foreground mt-1.5 block num-tabular tracking-tight'>
                  {subtitleText}
                </span>
              </div>
              {issue["labels.name"] && issue["labels.name"].length > 0 && (
                <div className='flex flex-wrap gap-1.5'>
                  {issue["labels.name"].map((label) => (
                    <Badge
                      key={label}
                      aria-label={t("issue.title", { defaultValue: "Label" })}
                      className='hover:scale-[1.03] transition-transform duration-normal ease-out cursor-pointer'
                    >
                      {label}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Content className='px-6 pb-6'>
          <div className='flex justify-end'>
            {issue.number != null && (
              <Link
                href={`/issues/${issue.number}`}
                aria-label={t("issue.permalink", {
                  defaultValue: "Open issue page",
                })}
                title={t("issue.permalink", {
                  defaultValue: "Open issue page",
                })}
                className='inline-flex items-center justify-center rounded-full w-8 h-8 text-default-500 hover:text-foreground hover:bg-[hsla(var(--glass-bg-hover))] transition-colors'
              >
                <BiLink size='1.25rem' aria-hidden='true' />
              </Link>
            )}
            <Button
              type='button'
              disabled={loadingBody}
              variant='ghost'
              size='icon'
              data-testid='issue-copy'
              aria-label={t("copy_button.copy_to_clipboard", {
                defaultValue: "Copy to clipboard",
              })}
              title={
                copied
                  ? t("copy_button.copied", { defaultValue: "Copied!" })
                  : undefined
              }
              onClick={handleCopy}
            >
              {copied ? (
                <MdCheck size='1.25rem' aria-hidden='true' />
              ) : (
                <MdContentCopy size='1.25rem' aria-hidden='true' />
              )}
            </Button>
          </div>
          <div className='prose prose-stone dark:prose-invert max-w-none prose-headings:text-foreground prose-p:text-muted-foreground prose-a:text-primary prose-a:no-underline hover:prose-a:underline'>
            {loadingBody ? (
              onRetryBody ? (
                <Button type='button' onClick={() => onRetryBody()}>
                  {t("admin.retry", { defaultValue: "Retry" })}
                </Button>
              ) : (
                <p>{t("global.loading")}</p>
              )
            ) : (
              <MarkdownContent>{sanitizeMarkdown(issue.body)}</MarkdownContent>
            )}
          </div>
          {(commentsData.length > 0 || issue.comments > 0) && (
            <ArticleComments
              number={issue.number}
              inlineComments={commentsData}
            />
          )}
        </Accordion.Content>
      </Accordion.Item>
    </Accordion.Root>
  );
});
