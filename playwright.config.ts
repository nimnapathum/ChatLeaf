import { defineConfig } from "@playwright/test";
export default defineConfig({ testDir: "tests/browser", fullyParallel: true, workers: 6, timeout: 15_000, expect: { timeout: 3_000 }, use: { actionTimeout: 3_000 }, reporter: "list" });
