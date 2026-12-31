import type { ExportDoc } from "../core/export-doc";
import { collectPictures } from "../core/pictures";
import { richText } from "../core/rich-text";
import { download, markdownFile } from "../core/save";
import { addToBinder } from "../panel/bind";
import { Panel } from "../panel/panel";
import { boxOf, copyAndTell, describe, losses, plural, reportSaved } from "../panel/shared";
import { findPart, larger, smaller } from "./find-part";
import { Picker } from "./picker";
import { readPart } from "./read-part";

/** Saves the article on any page, or a part that someone picks. Runs only after the toolbar button is used there. */
export function startSavePage(openPreview: (doc: ExportDoc) => Promise<void>): (pick: boolean) => void {
  let part: Element = document.body;
  /** True while the part is the one ChatLeaf found by itself. */
  let found = true;
  let inner: Element[] = [];

  const panel = new Panel({
    open() {}, includeQuestion() {},
    choose: () => void pick(),
    preview: () => preview(), save: () => save(), copy: () => copy(), bind: () => bind(),
    resize(larger_) {
      const next = larger_ ? larger(part) : inner.pop() ?? smaller(part);
      if (!next) return;
      if (larger_) inner.push(part);
      use(next, false);
    },
  }, true);
  const picker = new Picker(panel);
  const view = () => ({ top: 0, left: 0, right: document.documentElement.clientWidth, bottom: innerHeight });

  function place() {
    panel.messagesIn(view());
    if (!panel.cardIsOpen) return;
    if (!part.isConnected) return panel.closeCard();
    // Some wrappers have no box of their own, only what is in them.
    const box = boxOf(getComputedStyle(part).display === "contents" ? [...part.children] : [part]);
    panel.showAt(box, box, view(), part);
  }
  let waiting = false;
  const schedule = () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      place();
    });
  };
  document.addEventListener("scroll", schedule, { passive: true, capture: true });
  addEventListener("resize", schedule);

  /** Shows the card for a part. */
  function use(next: Element, isFound: boolean) {
    part = next;
    found = isFound;
    panel.messagesIn(view());
    try {
      const { doc, pictures, empty } = readPart(part, found);
      if (empty) {
        panel.closeCard();
        return panel.problem("There is nothing to save in this part", "ChatLeaf found no words or pictures here.", [{ label: "Choose another part", run: () => void pick() }, { label: "Close", run() {} }]);
      }
      panel.showCard({ ...describe(doc, pictures), larger: !!larger(part), smaller: !!(inner.length || smaller(part)) });
      place();
    } catch (error) {
      console.error("ChatLeaf:", error);
      cannot("ChatLeaf could not read this page", "Nothing was saved. Choose a smaller part, or reload the page and try again.");
    }
  }

  const cannot = (title: string, detail: string) => {
    panel.closeCard();
    panel.problem(title, detail, [{ label: "Choose a part", run: () => void pick() }, { label: "Close", run() {} }]);
  };

  async function pick() {
    panel.closeCard();
    const chosen = await picker.pick(part.isConnected && part !== document.body ? part : findPart());
    if (!chosen) return panel.leave();
    inner = [];
    use(chosen, false);
  }

  /** The part with its pictures copied, or undefined when that needs a decision first. */
  async function collect(accept: boolean, again: (accept: boolean) => void, without: string): Promise<ExportDoc | undefined> {
    const { doc, pictures } = readPart(part, found);
    const { assets, linked, failed } = await collectPictures(pictures);
    if (failed.length && !accept) {
      panel.closeCard();
      return void panel.problem(`${plural(failed.length, "picture")} could not be saved`, "Scroll until every picture shows, then try again. Or go on without, and the document marks the place.", [
        { label: "Try again", run: () => again(false) },
        { label: `${without} without ${failed.length === 1 ? "it" : "them"}`, run: () => again(true) },
        { label: "Cancel", run() {} },
      ]);
    }
    return { ...doc, assets, linked };
  }

  async function preview(accept = false): Promise<void> {
    try {
      const doc = await collect(accept, (yes) => void preview(yes), "Preview");
      if (!doc) return;
      await openPreview(doc);
      panel.closeCard(true);
    } catch (error) {
      console.error("ChatLeaf:", error);
      cannot("The preview could not open", "If ChatLeaf was just updated, reload this page and try again.");
    }
  }

  async function bind(accept = false): Promise<void> {
    try {
      const doc = await collect(accept, (yes) => void bind(yes), "Add");
      if (doc) await addToBinder(panel, doc);
    } catch (error) {
      console.error("ChatLeaf:", error);
      cannot("ChatLeaf could not read this page", "Nothing was added. Choose a smaller part, or reload the page and try again.");
    }
  }

  async function save(accept = false): Promise<void> {
    try {
      const doc = await collect(accept, (yes) => void save(yes), "Save");
      if (!doc) return;
      const file = markdownFile(doc);
      download(file);
      panel.closeCard(true);
      reportSaved(panel, file.name, doc);
    } catch (error) {
      console.error("ChatLeaf:", error);
      cannot("The page could not be saved", "Choose a smaller part, or reload the page and try again.");
    }
  }

  async function copy(): Promise<void> {
    try {
      const { doc, pictures } = readPart(part, found);
      const { assets, linked } = await collectPictures(pictures);
      const ready = await richText({ ...doc, assets, linked });
      panel.closeCard(true);
      await copyAndTell(panel, ready, "Copied with formatting", losses(ready));
    } catch (error) {
      console.error("ChatLeaf:", error);
      cannot("The page could not be copied", "Choose a smaller part, or reload the page and try again.");
    }
  }

  return (choose) => {
    if (choose) return void pick();
    inner = [];
    use(findPart(), true);
  };
}
