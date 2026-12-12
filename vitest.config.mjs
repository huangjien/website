import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  esbuild: {
    exclude: [],
    loader: "jsx",
    jsx: "automatic",
    include: /\/(src|tests)\/.*\.jsx?$/,
  },
  test: {
    setupFiles: ["./tests/setup.mjs"],
    include: [
      "tests/**/*.test.{mjs,jsx}",
      "tests/invariants/*.claim.{mjs,jsx}",
    ],
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
