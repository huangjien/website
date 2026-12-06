import { ApiError } from "../../../../../lib/apiClient";
import { dataApiFetch } from "../../../../../lib/dataApiClient";
import {
  dataApiRoute,
  listParams,
  validSegment,
} from "../../../../../lib/dataApiRoutes";

const handler = dataApiRoute(["GET"], async (req, res) => {
  const { id } = req.query;
  if (!validSegment(id)) {
    throw new ApiError("Invalid project id", 400);
  }

  const data = await dataApiFetch(`/projects/${id}/files`, {
    params: listParams(req.query),
  });
  res.status(200).json(data);
});

export default handler;

export const config = {
  api: {
    externalResolver: true,
  },
};
