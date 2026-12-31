import type { ExportDoc } from "../core/export-doc";
import { dataUrl, type Bound, type Request } from "../core/handover";
import type { Panel } from "./panel";
import { plural } from "./shared";

/** Puts a document into the binder, and says so. The pictures go first, one at a time, because a browser message has a size limit. */
export async function addToBinder(panel: Panel, doc: ExportDoc): Promise<void> {
  const send = async (message: Request) => {
    const answer = (await browser.runtime.sendMessage(message)) as Bound | undefined;
    if (!answer || "problem" in answer) throw new Refused(answer?.problem ?? "gone");
    return answer.parts;
  };
  const id = crypto.randomUUID();
  try {
    for (const asset of doc.assets) await send({ type: "bind-picture", part: id, id: asset.id, data: await dataUrl(asset) });
    const { title, sourceName, sourceUrl, sections, linked } = doc;
    const parts = await send({ type: "bind", part: { id, title, sourceName, sourceUrl, sections, linked, savedAt: doc.exportedAt.toISOString(), pictures: doc.assets.map((a) => a.id) } });
    panel.closeCard(true);
    panel.note("Added to your binder", `It holds ${plural(parts, "part")} now.`, { label: "Open binder", run: () => void browser.runtime.sendMessage({ type: "binder" } satisfies Request) });
  } catch (error) {
    console.error("ChatLeaf:", error);
    const why = error instanceof Refused ? error.message : "gone";
    panel.closeCard();
    if (why === "private") panel.problem("The binder is off in private windows", "It keeps its parts in this browser, and a private window should leave nothing behind. You can still save this as PDF or Markdown.", [{ label: "Close", run() {} }]);
    else if (why === "full") panel.problem("There is no room left for this", "Your browser gives ChatLeaf only so much space. Save your binder as a PDF and take parts out, then add this again.", [{ label: "Open binder", run: () => void browser.runtime.sendMessage({ type: "binder" } satisfies Request) }, { label: "Close", run() {} }]);
    else panel.problem("This could not be added to your binder", "If ChatLeaf was just updated, reload this page and try again.", [{ label: "Reload the page", run: () => location.reload() }, { label: "Close", run() {} }]);
  }
}

class Refused extends Error {}
