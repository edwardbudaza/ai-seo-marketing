import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Only exists inside the Workers runtime, so tests use a small stand-in.
      "cloudflare:workers": fileURLToPath(new URL("./src/test/cloudflare-workers.ts", import.meta.url)),
    },
  },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
