import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Unit tests run in plain Node. Only pure modules (processors, parsers,
 * services) are exercised here — no React Native or Expo runtime involved.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "workers/api-proxy/src/**/*.test.ts"],
    restoreMocks: true,
  },
});
