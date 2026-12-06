import {
  withErrorHandling,
  ApiError,
  ensureMethod,
} from "../../../lib/apiClient";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]";
import { dataApiFetch } from "../../../lib/dataApiClient";
import { parseBacklogSafe } from "../../../lib/backlogParser";

const handler = withErrorHandling(async (req, res) => {
  if (!ensureMethod(req, res, ["GET"])) {
    return;
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session) {
    throw new ApiError("Unauthorized", 401);
  }

  res.setHeader("Cache-Control", "no-store");

  const text = await dataApiFetch("/backlog", { parse: "text" });
  const { schema, ideas, error } = parseBacklogSafe(text);

  res.status(200).json({ schema, ideas, parseError: error });
});

export default handler;

export const config = {
  api: {
    externalResolver: true,
  },
};
