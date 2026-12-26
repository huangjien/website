import * as fc from "fast-check";

if (process.env.FC_SEED) {
  fc.configureGlobal({
    seed: Number(process.env.FC_SEED),
    path: process.env.FC_PATH || "",
  });
}
