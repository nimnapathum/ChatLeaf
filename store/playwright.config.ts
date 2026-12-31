import { defineConfig } from "@playwright/test";
/** Makes the store images with the built extension: npm run build && npm run store:images */
export default defineConfig({ testDir: ".", testMatch: "images.ts", fullyParallel: true, workers: 4, timeout: 40_000, reporter: "line", outputDir: "../test-results" });
