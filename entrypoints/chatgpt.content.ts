import { chatgpt } from "../src/adapters/chatgpt";
import { run } from "../src/panel/run";

export default defineContentScript({
  matches: ["https://chatgpt.com/*"],
  runAt: "document_idle",
  main: () => run(chatgpt),
});
