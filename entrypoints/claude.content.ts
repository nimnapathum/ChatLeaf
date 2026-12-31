import { claude } from "../src/adapters/claude";
import { run } from "../src/panel/run";

/** Apart from chatgpt.content.ts for the same reason as Gemini. */
export default defineContentScript({
  matches: ["https://claude.ai/*"],
  runAt: "document_idle",
  main: () => run(claude),
});
