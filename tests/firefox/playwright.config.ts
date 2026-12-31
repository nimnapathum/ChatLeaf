import { defineConfig } from "@playwright/test";
/** Runs the Firefox build in real Firefox: npm run build:firefox && npm run test:firefox */
export default defineConfig({ testDir: ".", fullyParallel: true, workers: 3, timeout: 100_000, reporter: "list", outputDir: "../../test-results/firefox" });
