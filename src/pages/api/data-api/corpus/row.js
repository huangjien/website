import { ApiError } from "../../../../lib/apiRoute";
import { dataApiRoute } from "../../../../lib/dataApiRoutes";
import { dataApiFetch } from "../../../../lib/dataApiClient";

const handler = dataApiRoute(["GET", "PUT", "DELETE"], async (req, res) => {
  // The editor PUTs the table in the JSON body; GET/DELETE carry it in the
  // query. Both shapes must pass this guard before the body check below.
  const body =
    req.method === "PUT" && req.body !== null && typeof req.body === "object"
      ? req.body
      : null;
  const queryTable = typeof req.query.table === "string" ? req.query.table : "";
  const table =
    queryTable || (typeof body?.table === "string" ? body.table : "");
  if (!table) {
    throw new ApiError("table is required", 400);
  }

  // dataApiFetch only forwards limit/after params, so the corpus key
  // rides in the pathname (same trick as the token delete route).
  const params = new URLSearchParams({ table });
  if (typeof req.query.id === "string" && req.query.id) {
    params.append("id", req.query.id);
  }

  if (req.method === "PUT") {
    if (
      body === null ||
      body.table !== table ||
      typeof body.row?.id !== "string" ||
      body.row.id === ""
    ) {
      throw new ApiError("table and row.id are required", 400);
    }
    const data = await dataApiFetch("/corpus/row", {
      method: "PUT",
      body: { table, row: body.row },
    });
    res.status(200).json(data);
    return;
  }

  if (req.method === "DELETE") {
    if (params.get("id") === null) {
      throw new ApiError("id is required", 400);
    }
    const data = await dataApiFetch(`/corpus/row?${params.toString()}`, {
      method: "DELETE",
    });
    res.status(200).json(data);
    return;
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
