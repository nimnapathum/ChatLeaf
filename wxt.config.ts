import { defineConfig } from "wxt";

/** Chrome reads woff2, so KaTeX's older font files are left out. */
const onlyWoff2 = {
  name: "only-woff2",
  enforce: "pre" as const,
  transform(code: string, id: string) {
    if (/katex.*\.css/.test(id) || code.includes("KaTeX_Main-Regular.woff")) return code.replace(/,\s*url\([^)]+\.(?:woff|ttf)\)\s*format\([^)]+\)/g, "");
  },
};

/** Gemini, Claude and saving any website are new, so the store package and its texts keep to ChatGPT for now. */
const forStore = process.argv.includes("zip");

export default defineConfig({
  ...(forStore && { filterEntrypoints: ["background", "chatgpt", "popup", "preview"] } /* no "page": it needs permissions */),
  outDir: "dist", // the default, .output, is hidden on a Mac
  vite: () => ({ plugins: [onlyWoff2] }),
  manifest: ({ browser }) => ({
    name: "ChatLeaf",
    description: "Save the ChatGPT answers you choose as a styled PDF or clean Markdown, with pictures. Not made by or connected to OpenAI.",
    // Lets ChatLeaf onto a page only when you use its toolbar button there, and only until you leave that page.
    ...(!forStore && { permissions: browser === "firefox" ? ["activeTab"] : ["activeTab", "scripting"] }),
    // In a private window, ChatLeaf runs apart and in memory only. Without this, Chrome cannot open the preview there. Firefox needs nothing.
    ...(browser !== "firefox" && { incognito: "split" as const }),
    ...(browser === "firefox" && {
      browser_specific_settings: {
        gecko: {
          id: "{26eeb59b-b5e3-45a9-b0dd-55c4008a8bae}", // must never change once it is in Mozilla's store
          strict_min_version: "140.0",
          data_collection_permissions: { required: ["none"] },
        },
      },
    }),
  }),
});
