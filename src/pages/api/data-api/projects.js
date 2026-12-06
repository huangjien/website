import { dataApiRoute, listParams } from "../../../lib/dataApiRoutes";
import { dataApiFetch } from "../../../lib/dataApiClient";

const handler = dataApiRoute(["GET"], async (req, res) => {
  const data = await dataApiFetch("/projects", {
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
