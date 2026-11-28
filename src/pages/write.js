import { useTitle } from "ahooks";
import { useTranslation } from "react-i18next";
import { signIn } from "next-auth/react";
import { BiLockAlt } from "react-icons/bi";
import { BlogEditor } from "../components/BlogEditor";
import Button from "../components/ui/button";
import LoadingSpinner from "../components/ui/loading-spinner";
import { useAuthorCapability } from "../lib/useAuthorCapability";

export default function Write() {
  const { t } = useTranslation();
  useTitle(t("studio.title"));
  const { authenticated, loading, error, refresh } = useAuthorCapability();

  if (loading) {
    return (
      <div className='glass-card mx-auto flex min-h-64 max-w-xl flex-col items-center justify-center gap-4 rounded-2xl p-8 text-center'>
        <LoadingSpinner />
        <p className='text-sm text-muted-foreground'>{t("studio.loading")}</p>
      </div>
    );
  }

  if (error) {
    return (
      <PrivateStudioState
        title={t("studio.unavailable_title")}
        description={t("studio.unavailable_description")}
        action={<Button onClick={refresh}>{t("studio.retry")}</Button>}
      />
    );
  }

  if (!authenticated) {
    return (
      <PrivateStudioState
        title={t("studio.sign_in_title")}
        description={t("studio.sign_in_description")}
        action={
          <Button onClick={() => signIn("github")}>
            {t("studio.sign_in_button")}
          </Button>
        }
      />
    );
  }

  return <BlogEditor />;
}

function PrivateStudioState({ title, description, action }) {
  return (
    <section className='glass-card mx-auto flex min-h-72 max-w-xl flex-col items-center justify-center gap-5 rounded-2xl p-8 text-center animate-fade-in'>
      <span className='flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-accent-foreground'>
        <BiLockAlt size='1.6rem' aria-hidden='true' />
      </span>
      <div className='space-y-2'>
        <h1 className='display text-2xl font-medium text-foreground'>
          {title}
        </h1>
        <p className='text-sm leading-6 text-muted-foreground'>{description}</p>
      </div>
      {action}
    </section>
  );
}
