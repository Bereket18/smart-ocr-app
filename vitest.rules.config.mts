import { defineConfig } from "vitest/config";

/**
 * Rules tests need the Firebase emulators running (`npm run test:rules`), so
 * they are excluded from the default unit-test run and from CI's `npm test`.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["rules-tests/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
