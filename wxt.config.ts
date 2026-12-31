import { defineConfig } from "wxt";

/** Chrome reads woff2, so KaTeX's older font files are left out. */
const onlyWoff2 = {
  name: "only-woff2",
  enforce: "pre" as const,
  transform(code: string, id: string) {
    if (/katex.*\.css/.test(id) || code.includes("KaTeX_Main-Regular.woff")) return code.replace(/,\s*url\([^)]+\.(?:woff|ttf)\)\s*format\([^)]+\)/g, "");
  },
};

export default defineConfig({
  outDir: "dist", // the default, .output, is hidden on a Mac
  vite: () => ({ plugins: [onlyWoff2] }),
  manifest: {
    name: "ChatLeaf",
    description: "Save the ChatGPT answers you choose as a styled PDF or clean Markdown, with pictures. Not made by or connected to OpenAI.",
  },
});
