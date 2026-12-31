import { chatgpt } from "../src/adapters/chatgpt";
import { Handover, type Request } from "../src/core/handover";
import { startSaveOne } from "../src/panel/save-one";

export default defineContentScript({
  matches: ["https://chatgpt.com/*"],
  runAt: "document_idle",
  main() {
    const site = [chatgpt].find((s) => s.matches(new URL(location.href)));
    if (!site) return;
    const handover = new Handover();
    const { status, openAnswer, choose } = startSaveOne(site, async (doc) => {
      const opened = await browser.runtime.sendMessage({ type: "preview", key: handover.add(doc) } satisfies Request);
      if (!opened) throw new Error("The preview tab did not open");
    });
    // Sent by the toolbar window and the preview tab.
    browser.runtime.onMessage.addListener((message: Request, _sender, reply) => {
      if (message?.type === "status") reply(status());
      if (message?.type === "open") {
        openAnswer(message.index);
        reply(true);
      }
      if (message?.type === "choose") {
        choose();
        reply(true);
      }
      if (message?.type === "document") reply(handover.document(message.key));
      if (message?.type === "picture") {
        handover.picture(message.key, message.id).then(reply, () => reply(undefined));
        return true; // the answer comes later
      }
    });
  },
});
