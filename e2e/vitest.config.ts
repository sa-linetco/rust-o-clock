import { defineConfig } from "vitest/config";

export default defineConfig({
  // Die Tests bauen aufeinander auf und steuern eine gemeinsame App.
  test: { include: ["e2e/**/*.test.ts"], bail: 1, testTimeout: 30_000, hookTimeout: 30_000 },
});
