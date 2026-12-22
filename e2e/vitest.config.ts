import { defineConfig } from "vitest/config";

export default defineConfig({
  // The tests build on each other and drive a shared app.
  test: { include: ["e2e/**/*.test.ts"], bail: 1, testTimeout: 30_000, hookTimeout: 30_000 },
});
