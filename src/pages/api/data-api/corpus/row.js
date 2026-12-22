import { ApiError } from "../../../../lib/apiClient";
import { dataApiRoute } from "../../../../lib/dataApiRoutes";
import { dataApiFetch } from "../../../../lib/dataApiClient";

const handler = dataApiRoute(["GET"], async (req, res) => {
  const table = typeof req.query.table === "string" ? req.query.table : "";
  if (!table) {
    throw new ApiError("table is required", 400);
  }

  // dataApiFetch only forwards limit/after params, so the corpus key
  // rides in the pathname (same trick as the token delete route).
  const params = new URLSearchParams({ table });
  if (typeof req.query.id === "string" && req.query.id) {
    params.append("id", req.query.id);
  }
  const data = await dataApiFetch(`/corpus/row?${params.toString()}`);
  res.status(200).json(data);
});

export default handler;

export const config = {
  api: {
    externalResolver: true,
  },
};
