import { getServerSession } from "next-auth/next";
import { ensureMethod, withErrorHandling } from "../../lib/apiClient";
import { authOptions } from "./auth/[...nextauth]";

const handler = withErrorHandling(async (req, res) => {
  if (!ensureMethod(req, res, ["GET"])) return;

  const session = await getServerSession(req, res, authOptions);
  // The capability depends on the session, so it must never be cached. A
  // cached answer keeps the navigation stale after a sign-in.
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    authenticated: Boolean(session?.user),
    canPublish: Boolean(session?.user),
  });
});

export default handler;
