"use client";
import { useState } from "react";
import { useRequest } from "ahooks";
import { useTranslation } from "react-i18next";
import { BiKey } from "react-icons/bi";
import Badge from "../ui/badge";
import Button from "../ui/button";
import Input from "../ui/input";
import EmptyState from "../EmptyState";
import { Select, SelectItem } from "../ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../ui/dialog";
import { fetchAdminResource } from "../../lib/useAdminResource";
import { formatUnixTime } from "../../lib/format";
import { TabError, TabLoading } from "./TabStates";

const tokenStatus = (item, nowSeconds) => {
  if (item?.revoked_at) {
    return "revoked";
  }
  if (item?.expires_at && item.expires_at <= nowSeconds) {
    return "expired";
  }
  return "active";
};

/**
 * Tokens tab: create and revoke data-api access tokens through the
 * site's admin-key-guarded proxy route.
 * @returns {JSX.Element} The rendered tokens tab.
 */
export default function TokensTab() {
  const { t } = useTranslation();
  const list = useRequest(() => fetchAdminResource("tokens"), {
    cacheKey: "admin-tokens",
  });
  const [name, setName] = useState("");
  const [scope, setScope] = useState("read");
  const [days, setDays] = useState(30);
  const [created, setCreated] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(null);
  const [copied, setCopied] = useState(false);

  const createToken = async () => {
    setSubmitting(true);
    setActionError(null);
    try {
      const result = await fetchAdminResource("tokens", {
        method: "POST",
        body: { name: name.trim(), scope, days: Number(days) },
      });
      setCreated(result?.token ?? null);
      setCopied(false);
      setName("");
      list.refresh();
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const revokeToken = async () => {
    const id = confirmRevoke?.id;
    setConfirmRevoke(null);
    setActionError(null);
    try {
      await fetchAdminResource(`tokens?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      list.refresh();
    } catch (error) {
      setActionError(error.message);
    }
  };

  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(created);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (list.loading && !list.data) {
    return <TabLoading rows={3} />;
  }
  if (list.error) {
    if (list.error.message?.toLowerCase().includes("not configured")) {
      return (
        <EmptyState message={t("admin.tokens.not_configured")} icon={BiKey} />
      );
    }
    return <TabError message={list.error.message} onRetry={list.refresh} />;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const items = Array.isArray(list.data?.items) ? list.data.items : [];

  return (
    <div className='min-h-max' data-testid='tokens-tab'>
      <div
        data-testid='token-create-form'
        className='rounded-xl glass p-4 shadow-sm m-2 space-y-3'
      >
        <div className='flex flex-wrap items-end gap-4'>
          <label className='flex flex-col gap-1 text-sm text-muted-foreground'>
            {t("admin.tokens.name")}
            <Input
              data-testid='token-name'
              className='w-56'
              placeholder={t("admin.tokens.name_placeholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className='flex flex-col gap-1 text-sm text-muted-foreground'>
            {t("admin.tokens.scope")}
            <Select
              className='w-32'
              selectedKeys={[scope]}
              onSelectionChange={(selection) => {
                const next = [...selection][0];
                if (next) setScope(next);
              }}
            >
              <SelectItem value='read'>read</SelectItem>
              <SelectItem value='write'>write</SelectItem>
            </Select>
          </label>
          <label className='flex flex-col gap-1 text-sm text-muted-foreground'>
            {t("admin.tokens.days")}
            <Input
              data-testid='token-days'
              className='w-24'
              type='number'
              min='1'
              max='365'
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </label>
          <Button
            data-testid='token-create'
            variant='secondary'
            onClick={createToken}
            disabled={submitting || !name.trim()}
          >
            {t("admin.tokens.create")}
          </Button>
        </div>
        {actionError && (
          <p
            data-testid='token-action-error'
            className='text-sm text-destructive'
          >
            {actionError}
          </p>
        )}
        {created && (
          <div data-testid='token-created' className='space-y-2'>
            <p className='text-sm text-destructive'>
              {t("admin.tokens.created_warning")}
            </p>
            <div className='flex items-center gap-2'>
              <code
                data-testid='token-plaintext'
                className='flex-1 rounded-md bg-muted px-3 py-2 text-sm break-all'
              >
                {created}
              </code>
              <Button variant='outline' size='sm' onClick={copyToken}>
                {copied ? t("global.copy_to_clipboard") : t("global.copy")}
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className='hidden lg:block overflow-x-auto rounded-md border m-2'>
        <table
          data-testid='table'
          className='w-full text-left min-h-max text-lg'
        >
          <thead className='bg-muted'>
            <tr>
              <th className='p-3 text-lg font-semibold'>
                {t("admin.tokens.name")}
              </th>
              <th className='p-3 text-lg font-semibold'>
                {t("admin.tokens.scope")}
              </th>
              <th className='p-3 text-lg font-semibold'>
                {t("admin.tokens.expires")}
              </th>
              <th className='p-3 text-lg font-semibold'>
                {t("admin.tokens.status")}
              </th>
              <th className='p-3' aria-hidden='true' />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const status = tokenStatus(item, nowSeconds);
              return (
                <tr
                  key={item.id}
                  data-testid='tokens-row'
                  className='odd:bg-muted/40 hover:bg-accent/20 transition-all duration-fast ease-out'
                >
                  <td className='p-3'>{item.name}</td>
                  <td className='p-3 font-mono text-sm'>{item.scope}</td>
                  <td className='p-3 whitespace-nowrap'>
                    {formatUnixTime(item.expires_at)}
                  </td>
                  <td className='p-3'>
                    <Badge
                      variant={
                        status === "active"
                          ? "success"
                          : status === "expired"
                            ? "outline"
                            : "warning"
                      }
                    >
                      {t(`admin.tokens.${status}`)}
                    </Badge>
                  </td>
                  <td className='p-3 text-right'>
                    {status !== "revoked" && (
                      <Button
                        data-testid='token-revoke'
                        variant='outline'
                        size='sm'
                        onClick={() => setConfirmRevoke(item)}
                      >
                        {t("admin.tokens.revoke")}
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr>
                <td className='p-3' colSpan={5}>
                  {t("admin.tokens.empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className='lg:hidden space-y-4 m-2'>
        {items.map((item) => {
          const status = tokenStatus(item, nowSeconds);
          return (
            <div
              key={item.id}
              className='rounded-xl glass p-4 shadow-sm space-y-2'
            >
              <div className='flex items-center justify-between gap-2'>
                <span className='text-lg'>{item.name}</span>
                <Badge
                  variant={
                    status === "active"
                      ? "success"
                      : status === "expired"
                        ? "outline"
                        : "warning"
                  }
                >
                  {t(`admin.tokens.${status}`)}
                </Badge>
              </div>
              <div className='text-sm text-muted-foreground'>
                {item.scope} · {t("admin.tokens.expires")}{" "}
                {formatUnixTime(item.expires_at)}
              </div>
              {status !== "revoked" && (
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => setConfirmRevoke(item)}
                >
                  {t("admin.tokens.revoke")}
                </Button>
              )}
            </div>
          );
        })}
      </div>

      <Dialog open={Boolean(confirmRevoke)} onOpenChange={setConfirmRevoke}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("admin.tokens.revoke_confirm_title")}</DialogTitle>
            <DialogDescription>
              {t("admin.tokens.revoke_confirm", { name: confirmRevoke?.name })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => setConfirmRevoke(null)}>
              {t("global.cancel")}
            </Button>
            <Button variant='warning' onClick={revokeToken}>
              {t("global.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
