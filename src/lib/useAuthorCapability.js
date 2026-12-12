import { useRequest } from "ahooks";
import { useSession } from "next-auth/react";

const getAuthorCapability = async () => {
  const response = await fetch("/api/author");
  if (!response.ok) {
    throw new Error("Failed to verify publishing access");
  }
  return response.json();
};

export const useAuthorCapability = () => {
  const { data: session, status } = useSession();
  const { data, loading, error, refresh } = useRequest(getAuthorCapability, {
    refreshDeps: [status, session?.user?.email],
  });

  return {
    authenticated: !loading && !error && Boolean(data?.authenticated),
    canPublish: !loading && !error && Boolean(data?.canPublish),
    loading,
    error,
    refresh,
  };
};
