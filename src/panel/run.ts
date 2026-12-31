import type { SiteAdapter } from "../adapters/types";
import type { ExportDoc } from "../core/export-doc";
import { Handover, type Request } from "../core/handover";
import { startSaveOne } from "./save-one";

/** Opens the preview tab for a document, which then asks this page for it. */
export const previewThrough = (handover: Handover) => async (doc: ExportDoc) => {
  const opened = await browser.runtime.sendMessage({ type: "preview", key: handover.add(doc) } satisfies Request);
  if (!opened) throw new Error("The preview tab did not open");
};

/** Returns true when the answer comes later. */
export function answerPreview(handover: Handover, message: Request, reply: (answer?: unknown) => void): true | undefined {
  if (message?.type === "document") reply(handover.document(message.key));
  if (message?.type !== "picture") return undefined;
  handover.picture(message.key, message.id).then(reply, () => reply(undefined));
  return true;
}

/** Starts ChatLeaf on a chat website, and answers the toolbar window and the preview tab. */
export function run(site: SiteAdapter) {
  const handover = new Handover();
  const { status, openAnswer, choose } = startSaveOne(site, previewThrough(handover));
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
    return answerPreview(handover, message, reply);
  });
}
