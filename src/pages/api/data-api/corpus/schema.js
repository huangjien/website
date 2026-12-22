import { dataApiRoute } from "../../../../lib/dataApiRoutes";
import { dataApiFetch } from "../../../../lib/dataApiClient";

const handler = dataApiRoute(["GET"], async (_req, res) => {
  const data = await dataApiFetch("/corpus/schema");
  res.status(200).json(data);
});

export default handler;

export const config = {
  api: {
    externalResolver: true,
  },
};
