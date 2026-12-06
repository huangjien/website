import { ApiError } from "../../../lib/apiClient";
import { dataApiRoute } from "../../../lib/dataApiRoutes";
import { dataApiFetch } from "../../../lib/dataApiClient";

const NAME_PATTERN = /^[\p{L}\p{N} _.-]{1,80}$/u;
const SCOPES = ["read", "write"];
const ID_PATTERN = /^[a-f0-9]{32}$/;

function validateTokenRequest(payload) {
  if (!payload || typeof payload !== "object") {
    return false;
  }
  const { name, scope, days } = payload;
  return (
    typeof name === "string" &&
    NAME_PATTERN.test(name) &&
    SCOPES.includes(scope) &&
    Number.isInteger(days) &&
    days >= 1 &&
    days <= 365
  );
}

const handler = dataApiRoute(["GET", "POST", "DELETE"], async (req, res) => {
  if (req.method === "POST") {
    if (!validateTokenRequest(req.body)) {
      throw new ApiError("Invalid token request", 400);
    }

    const data = await dataApiFetch("/admin/tokens/api", {
      method: "POST",
      body: req.body,
      admin: true,
    });
    res.status(201).json(data);
    return;
  }

  if (req.method === "GET") {
    const data = await dataApiFetch("/admin/tokens/api", { admin: true });
    res.status(200).json(data);
    return;
  }

  const { id } = req.query;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) {
    throw new ApiError("Invalid token request", 400);
  }

  await dataApiFetch(`/admin/tokens/api/${id}`, {
    method: "DELETE",
    admin: true,
  });
  res.status(200).json({ revoked: id });
});

export default handler;

export const config = {
  api: {
    externalResolver: true,
  },
};
