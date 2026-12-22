import { ApiError } from "../../../../lib/apiClient";
import { dataApiRoute } from "../../../../lib/dataApiRoutes";
import { dataApiFetch } from "../../../../lib/dataApiClient";

const handler = dataApiRoute(["POST"], async (req, res) => {
  const body = req.body ?? {};
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (!query) {
    throw new ApiError("query is required", 400);
  }

  const payload = { query };
  if (Number.isInteger(body.k) && body.k >= 1 && body.k <= 25) {
    payload.k = body.k;
  }
  if (typeof body.table === "string" && body.table) {
    payload.table = body.table;
  }

  const data = await dataApiFetch("/corpus/search", {
    method: "POST",
    body: payload,
  });
  res.status(200).json(data);
});

export default handler;

export const config = {
  api: {
    externalResolver: true,
  },
};
