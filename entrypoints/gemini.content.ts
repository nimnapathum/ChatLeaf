import { gemini } from "../src/adapters/gemini";
import { run } from "../src/panel/run";

/** Apart from chatgpt.content.ts, so that the store package can leave Gemini out until people have used it on real chats. */
export default defineContentScript({
  matches: ["https://gemini.google.com/*"],
  runAt: "document_idle",
  main: () => run(gemini),
});
