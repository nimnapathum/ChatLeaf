import { CHANNEL, keepBinder, LOCK, onePart, openBinder, picturesOf, type News, type Part } from "../core/binder";
import { blocksOf, fromHtml, groups, move, nameOfPart, OWN, toHtml, type Blocks } from "./bound";
import type { Edits } from "./edits";

type Page = {
  list: HTMLElement;
  title: () => string;
  edits: () => Edits | undefined;
  /** Gives pictures their final size. */
  ready: (blocks: Blocks) => Promise<Blocks>;
  /** Makes the pages again after `act` changed the binder. */
  change: (act: () => void) => void;
  /** Shows the first block of a part. */
  show: (block: HTMLElement) => void;
  say: (words: string) => void;
  /** Called with true when the last changes could not be kept, and with false when they are. */
  trouble: (on: boolean) => void;
};

/** The binder in the preview: its parts in a list, and everything kept in this browser as it changes. */
export class BinderPage {
  readonly parts = new Map<string, Part>();
  /** Changes that are not kept yet. */
  pending = false;
  /** The text of every part that has been in the document, as it is kept. */
  private kept = new Map<string, string>();
  private saved: { blocks?: Blocks; title: string } = { title: "" };
  private timer = 0;
  /** Starts when the pages are first made. A part that comes in before that waits. */
  private start!: () => void;
  private work = new Promise<void>((resolve) => (this.start = resolve));
  private dragged = "";

  constructor(private page: Page) {
    const { list } = page;
    list.addEventListener("click", (e) => {
      const button = (e.target as Element).closest<HTMLElement>("[data-do]");
      const id = button?.closest("li")?.dataset.id;
      if (id && button.getAttribute("aria-disabled") !== "true" && (e.detail < 2 || button.dataset.do !== "remove")) this.act(id, button.dataset.do!);
    });
    list.addEventListener("dragstart", (e) => {
      this.dragged = (e.target as Element).closest("li")?.dataset.id ?? "";
      e.dataTransfer!.effectAllowed = "move";
      e.dataTransfer!.setData("text/plain", "");
    });
    const spot = (e: DragEvent) => {
      const li = (e.target as Element).closest?.<HTMLElement>("li");
      if (!li || !this.dragged) return undefined;
      const box = li.getBoundingClientRect();
      return { li, below: e.clientY > box.top + box.height / 2 };
    };
    const clear = () => list.querySelectorAll("li").forEach((li) => li.classList.remove("above", "below"));
    list.addEventListener("dragover", (e) => {
      const at = spot(e);
      if (!at) return;
      e.preventDefault();
      clear();
      at.li.classList.add(at.below ? "below" : "above");
    });
    list.addEventListener("dragleave", clear);
    list.addEventListener("dragend", () => { clear(); this.dragged = ""; });
    list.addEventListener("drop", (e) => {
      const at = spot(e);
      clear();
      if (!at) return;
      e.preventDefault();
      const order = this.order();
      const from = order.indexOf(this.dragged);
      const to = order.indexOf(at.li.dataset.id!) + Number(at.below);
      this.moveTo(this.dragged, to > from ? to - 1 : to);
    });
  }

  /** False when the binder is open in another tab. Two tabs would write over each other. */
  static alone = () => new Promise<boolean>((resolve) => {
    // After a reload, the page before may need a moment to let go.
    navigator.locks.request(LOCK, { signal: AbortSignal.timeout(1500) }, () => {
      resolve(true);
      return new Promise(() => {}); // as long as this tab lives
    }).catch(() => resolve(false));
  });

  async load(): Promise<{ blocks: Blocks; title: string }> {
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = ({ data }: MessageEvent<News>) => {
      if (data.type === "added") this.work = this.work.then(() => this.receive(data.id)).catch((error) => console.error("ChatLeaf:", error));
      if (data.type !== "show") return;
      channel.postMessage({ type: "here" } satisfies News);
      void browser.tabs.getCurrent().then(async (tab) => {
        if (!tab?.id) return;
        await browser.tabs.update(tab.id, { active: true });
        if (tab.windowId !== undefined) await browser.windows?.update(tab.windowId, { focused: true });
      });
    };
    const { parts, about } = await openBinder();
    const blocks = fromHtml(about.own, OWN, () => undefined);
    for (const part of parts) blocks.push(...(await this.read(part)));
    return { blocks, title: about.title };
  }

  /** After the pages are first made: from here on, only changes are kept. */
  begin() {
    const { blocks } = this.page.edits()!;
    for (const [id, own] of groups(blocks)) this.kept.set(id, toHtml(own));
    this.saved = { blocks, title: this.page.title() };
    this.start();
    // Asks the browser not to clear the binder when the disk is nearly full. Firefox would show a question for this.
    if (!import.meta.env.FIREFOX) void navigator.storage.persist().catch(() => {});
  }

  /** Brings the tab to the front in which the binder is open, as soon as that tab has time. */
  static showOther() {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ type: "show" } satisfies News);
    channel.close();
  }

  private async read(part: Part): Promise<Blocks> {
    this.parts.set(part.id, part);
    const pictures = await picturesOf(part.id);
    return blocksOf(part, (id) => pictures.get(id) ?? part.linked[id]);
  }

  /** A part that was added from a chat or a page while the binder is open. */
  private async receive(id: string) {
    const part = this.parts.has(id) ? undefined : await onePart(id);
    const edits = this.page.edits();
    if (!part || !edits) return;
    const blocks = await this.page.ready(await this.read(part));
    this.page.change(() => {
      edits.append(blocks);
      this.kept.set(id, toHtml(blocks));
    });
    this.page.say(`“${nameOfPart(blocks).title}” was added at the end`);
  }

  private order = () => [...groups(this.page.edits()!.blocks).keys()].filter((id) => id !== OWN);

  private act(id: string, what: string) {
    const edits = this.page.edits()!;
    const own = groups(edits.blocks).get(id)!;
    const at = this.order().indexOf(id);
    if (what === "show") return this.page.show(own[0]!);
    if (what === "up" || what === "down") {
      this.moveTo(id, at + (what === "up" ? -1 : 1));
      const button = this.page.list.querySelector<HTMLElement>(`[data-id="${id}"] [data-do="${what}"]`)!;
      return button.focus();
    }
    this.page.change(() => edits.arrange(edits.blocks.filter((b) => b.dataset.part !== id)));
    this.page.say(`“${nameOfPart(own).title}” was taken out. Undo brings it back.`);
    const next = this.page.list.querySelectorAll<HTMLElement>('[data-do="remove"]');
    (next[Math.min(at, next.length - 1)] ?? this.page.list).focus();
  }

  private moveTo(id: string, to: number) {
    const edits = this.page.edits()!;
    const order = this.order();
    if (to < 0 || to >= order.length || to === order.indexOf(id)) return;
    this.page.change(() => edits.arrange(move(edits.blocks, id, to)));
    this.page.say(`Moved to place ${to + 1} of ${order.length}`);
  }

  empty() {
    const edits = this.page.edits()!;
    this.page.change(() => edits.arrange([]));
    this.page.say("The binder is empty. Undo brings everything back while this tab is open.");
  }

  /** Shows the parts, and keeps what changed a moment later. */
  update() {
    const { list, edits, title } = this.page;
    const { blocks } = edits()!;
    const all = [...groups(blocks)].filter(([id]) => id !== OWN);
    const held = list.contains(document.activeElement) ? (document.activeElement as HTMLElement) : undefined;
    const focused = held && [held.closest("li")?.dataset.id, held.dataset.do];
    list.replaceChildren(...all.map(([id, own], i) => {
      const { title, start } = nameOfPart(own);
      const item = document.createElement("li");
      item.dataset.id = id;
      item.draggable = true;
      const button = (what: string, label: string, icon: string, off = false) => {
        const el = document.createElement("button");
        el.type = "button";
        el.dataset.do = what;
        el.title = label;
        el.setAttribute("aria-label", `${label}: ${title}`);
        el.setAttribute("aria-disabled", String(off));
        el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>`;
        return el;
      };
      const name = document.createElement("button");
      name.type = "button";
      name.className = "name";
      name.dataset.do = "show";
      const [bold, small] = [document.createElement("b"), document.createElement("span")];
      bold.textContent = title;
      small.textContent = [this.parts.get(id)!.sourceName, start === title ? "" : start].filter(Boolean).join(": ");
      name.append(bold, small);
      item.append(name, button("up", "Move up", "M12 19V5M6 11l6-6 6 6", !i), button("down", "Move down", "M12 5v14M6 13l6 6 6-6", i === all.length - 1), button("remove", "Take out", "m6 6 12 12M18 6 6 18"));
      return item;
    }));
    if (focused?.[0]) list.querySelector<HTMLElement>(`[data-id="${focused[0]}"] [data-do="${focused[1]}"]`)?.focus({ preventScroll: true });
    if (blocks === this.saved.blocks && title() === this.saved.title) return;
    this.pending = true;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(this.keep, 300);
  }

  keep = () => {
    clearTimeout(this.timer);
    const edits = this.page.edits();
    if (!edits || !this.pending) return;
    const { blocks } = edits;
    const now = { blocks, title: this.page.title() };
    const all = groups(blocks);
    const about = { title: now.title, own: toHtml(all.get(OWN) ?? []) };
    all.delete(OWN);
    const parts = [...all].map(([id, own]) => ({ id, html: toHtml(own) }));
    const changed = parts.map(({ id, html }) => ({ id, ...(html !== this.kept.get(id) && { html }) }));
    // Only these can have been taken out. A part that is still coming in is not among the blocks yet.
    const known = new Set(this.kept.keys());
    this.work = this.work.then(() => keepBinder(changed, about, known)).then(() => {
      for (const { id, html } of parts) this.kept.set(id, html);
      this.saved = now;
      this.pending = edits.blocks !== blocks || this.page.title() !== now.title;
      this.page.trouble(false);
    }).catch((error) => {
      console.error("ChatLeaf:", error);
      this.page.trouble(true);
    });
  };
}
