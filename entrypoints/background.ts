import { addPart, CHANNEL, keepPicture, tidyBinder, type News } from "../src/core/binder";
import type { Bound, Request } from "../src/core/handover";

/** Opens ChatLeaf's own tabs, and keeps the binder. A page can do neither by itself. */
export default defineBackground(() => {
  browser.runtime.onMessage.addListener((message: Request, sender, reply) => {
    const { tab } = sender;
    if (message?.type === "preview" && tab?.id) {
      openTab(`/preview.html?tab=${tab.id}&key=${encodeURIComponent(message.key)}`, tab).then(() => reply(true), () => reply(false));
      return true; // the answer comes later
    }
    if (message?.type === "binder") {
      showBinder(tab).then(() => reply(true), () => reply(false));
      return true;
    }
    if (message?.type !== "bind" && message?.type !== "bind-picture") return;
    // A private window should leave nothing behind on the computer.
    if (tab?.incognito) return void reply({ problem: "private" } satisfies Bound);
    const work = message.type === "bind" ? addPart(message.part) : keepPicture(message.part, message.id, message.data).then(() => 0);
    work.then((parts) => {
      reply({ parts } satisfies Bound);
      if (message.type === "bind") tell({ type: "added", id: message.part.id });
    }, (error: unknown) => {
      console.error("ChatLeaf:", error);
      reply({ problem: (error as DOMException | null)?.name === "QuotaExceededError" ? "full" : "gone" } satisfies Bound);
    });
    return true;
  });
  // What was taken out of the binder does not stay on the computer until the binder is opened again.
  browser.runtime.onStartup.addListener(() => void tidyBinder().catch((error) => console.error("ChatLeaf:", error)));
});

type Tab = { id?: number | undefined; index: number; windowId?: number | undefined };
const openTab = (path: string, tab?: Tab) => browser.tabs.create({
  url: browser.runtime.getURL(path as "/preview.html"), ...(tab?.id && { index: tab.index + 1, windowId: tab.windowId, openerTabId: tab.id }),
});

function tell(news: News) {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(news);
  channel.close();
}

/** One binder needs one tab. If it is open already, that tab comes to the front by itself. */
async function showBinder(tab?: Tab) {
  const channel = new BroadcastChannel(CHANNEL);
  const here = await new Promise<boolean>((resolve) => {
    channel.onmessage = ({ data }: MessageEvent<News>) => data.type === "here" && resolve(true);
    channel.postMessage({ type: "show" } satisfies News);
    setTimeout(() => resolve(false), 250);
  });
  channel.close();
  if (!here) await openTab("/preview.html?binder", tab);
}
