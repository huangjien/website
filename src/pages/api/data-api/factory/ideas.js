import { dataApiRoute } from "../../../../lib/dataApiRoutes";
import { dataApiFetch } from "../../../../lib/dataApiClient";
import { toIdeaCards } from "../../../../lib/factoryIdeas";
import { assertSupportedSchemaVersion } from "../../../../lib/factorySchema";

const handler = dataApiRoute(["GET"], async (_req, res) => {
  const mirror = await dataApiFetch("/factory/ideas");
  assertSupportedSchemaVersion(mirror?.schemaVersion);
  res.status(200).json({
    schemaVersion: mirror.schemaVersion,
    importedAt: mirror.importedAt,
    ideas: toIdeaCards(mirror.ideas),
  });
});

export default handler;
