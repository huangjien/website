import base from "../../vitest.config.mjs";

// Run the follow-up regressions independently of the rest of the suite.
export default {
  ...base,
  test: { ...base.test, include: ["tests/invariants/*.claim.{mjs,jsx}"] },
};
