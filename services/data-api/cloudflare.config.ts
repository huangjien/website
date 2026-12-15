import { bindings, defineConfig } from "cf/config";

/**
 * Secret-like files were detected but not read or migrated: .dev.vars. Only `secrets.required` entries are migrated.
 * @see https://developers.cloudflare.com/workers/configuration/secrets/
 *
 * `cf` is declared in the repo root package.json (the package that owns
 * this worker); `.dev.vars` keeps feeding local `cf dev` with the same
 * secrets wrangler used.
 */

export default defineConfig({
  worker: {
    name: "data-api",
    compatibilityDate: "2026-11-01",
    entrypoint: "worker.mjs",
    workersDev: false,
    previewUrls: false,
    observability: {
      enabled: true,
    },
    domains: ["data.huangjien.com"],
    env: {
      DB: bindings.d1({
        name: "ai-video-data",
        id: "24446052-5df9-43bc-a65e-278459edc05f",
      }),
      FILES: bindings.r2({
        name: "ai-video-data",
      }),
    },
  },
});
