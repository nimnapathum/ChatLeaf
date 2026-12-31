import type { Request } from "../src/core/handover";

/** Opens the preview beside the chat. A page cannot open an extension's own tab by itself. */
export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message: Request, sender, reply) => {
    if (message?.type !== "preview" || !sender.tab?.id) return;
    const { id, index, windowId } = sender.tab;
    const url = `${browser.runtime.getURL("/preview.html")}?tab=${id}&key=${encodeURIComponent(message.key)}`;
    browser.tabs.create({ url, index: index + 1, windowId, openerTabId: id }).then(() => reply(true), () => reply(false));
    return true; // the answer comes later
  });
});
