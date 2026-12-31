import { defineConfig } from "@playwright/test";
/** Makes the images with the built extension: npm run build, then npm run store:images or npm run readme:images */
export default defineConfig({ testDir: ".", testMatch: "*images.ts", fullyParallel: true, workers: 4, timeout: 40_000, reporter: "line", outputDir: "../test-results" });
