import { withErrorHandling, ApiError, ensureMethod } from "../../lib/apiRoute";
import { githubFetch, githubError } from "../../lib/githubFetch";
import { getServerSession } from "next-auth/next";
import { authOptions } from "./auth/[...nextauth]";

const handler = withErrorHandling(async (req, res) => {
  if (!ensureMethod(req, res, ["GET"])) {
    return;
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session) {
    throw new ApiError("Unauthorized", 401);
  }

  if (!process.env.GITHUB_TOKEN) {
    throw new ApiError("GitHub token not configured", 500);
  }

  if (!process.env.GITHUB_REPO) {
    throw new ApiError("GitHub repository not configured", 500);
  }

  const response = await githubFetch(
    `${process.env.GITHUB_REPO}/issues?labels=settings`,
  );

  if (!response.ok) {
    throw await githubError(response);
  }

  const data = await response.json();

  if (!Array.isArray(data)) {
    throw new ApiError("Invalid response from GitHub API", 502);
  }

  const result = data
    .filter((issue) => issue.body != null)
    .map((issue) => issue.body)
    .join("\n");

  res.status(200).json({ result });
});

export default handler;

export const config = {
  api: {
    externalResolver: true,
  },
};
