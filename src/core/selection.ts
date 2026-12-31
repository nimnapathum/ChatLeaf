import type { Asset, PictureRef, Section } from "./export-doc";
import type { Codes } from "./long-code";
import { Order, type Seen } from "./order";
import { collectPictures, type Collected } from "./pictures";

/** A message as it was on the page. The page may remove it at any time, so its pictures are copied at once. */
type Copy = { section: Section; pictures: PictureRef[]; mark: string; local: Promise<Collected> };

export type Look = Seen & {
  kind: Section["kind"];
  /** Changes when the content does. undefined when there is nothing to copy yet. */
  mark?: string;
  read: () => { section: Section; pictures: PictureRef[] };
};

type Span = { from: string; to: string; skip: Set<string> };

const isLocal = (p: PictureRef) => !/^https?:/.test(p.src);

/** The messages someone has ticked, kept in the order of the chat. */
export class Selection {
  private order = new Order();
  private kinds = new Map<string, Section["kind"]>();
  private copies = new Map<string, Copy>();
  /** Messages that loaded but hold nothing we can save, with the state they were in. */
  private hollow = new Map<string, string>();
  private ticked = new Set<string>();
  /** Long code, collected line by line as it passes the screen. */
  readonly codes: Codes = new Map();
  /** Ranges with messages that were not loaded. They fill up as you scroll past. */
  private spans: Span[] = [];
  /** Answers whose question was not loaded. */
  private wanting = new Set<string>();

  /** Takes in what the page shows now. */
  look(page: (Look | null)[], again = false) {
    this.order.add(page);
    for (const item of page) {
      if (!item) continue;
      this.kinds.set(item.id, item.kind);
      if (item.mark === undefined || (!again && (this.copies.get(item.id)?.mark ?? this.hollow.get(item.id)) === item.mark)) continue;
      let content: ReturnType<Look["read"]> | undefined;
      try {
        content = item.read();
      } catch (error) {
        console.error("ChatLeaf:", error); // one odd message must not stop the others
      }
      const { section, pictures } = content ?? { section: { html: "" } as Section, pictures: [] };
      // Pictures on other websites keep their address, so they can wait until they are needed.
      if (!section.html) {
        if (!this.copies.has(item.id)) this.hollow.set(item.id, item.mark);
        continue;
      }
      this.hollow.delete(item.id);
      this.copies.set(item.id, { section, pictures, mark: item.mark, local: collectPictures(pictures.filter(isLocal)) });
    }
    this.fill();
  }

  has = (id: string) => this.ticked.has(id);
  canTick = (id: string) => this.copies.has(id);
  private done = (id: string) => this.copies.has(id) || this.hollow.has(id);

  /** True when the message is copied and the page has given an address for each of its pictures. */
  ready = (id: string) => this.done(id) && !this.copies.get(id)?.pictures.some((p) => !p.src);

  /** True when lines of code are missing from the copy. */
  cut = (id: string) => !!this.copies.get(id)?.section.html.includes('data-incomplete=""');

  /** Waits for pictures that exist only while the page shows them. */
  async keep(ids: string[]) {
    await Promise.all(ids.map((id) => this.copies.get(id)?.local));
  }

  /** Every message known so far, loaded or not. */
  get known() {
    return this.order.ids.length;
  }

  /** Messages that loaded but could not be read, or were empty. */
  get unreadable() {
    return this.hollow.size;
  }

  tickAll() {
    this.copies.forEach((_, id) => this.ticked.add(id));
    this.spans.forEach((s) => s.skip.clear());
  }

  private get ends(): [string, string] | undefined {
    const ids = this.order.ids.filter(this.canTick);
    return ids.length ? [ids[0]!, ids.at(-1)!] : undefined;
  }

  /** What is missing between the first and the last message: a stretch we never saw, or only the content of some. */
  get missing(): "nothing" | "content" | "stretch" {
    if (!this.ends) return "stretch";
    const { ids, whole } = this.order.between(...this.ends);
    return !whole ? "stretch" : ids.every(this.done) ? "nothing" : "content";
  }

  /** Whatever is still missing joins by itself when it loads later. */
  expectAll() {
    if (this.ends && this.missing !== "nothing") this.spans.push({ from: this.ends[0], to: this.ends[1], skip: new Set() });
  }

  tick(id: string, on: boolean, options: { from?: string; withQuestion: boolean }) {
    if (!on) {
      const ids = options.from ? this.order.between(options.from, id).ids : [id];
      ids.forEach((one) => {
        this.ticked.delete(one);
        this.wanting.delete(one);
        this.spans.forEach((s) => s.skip.add(one));
        // Taking a question away is a choice too.
        this.wanting.forEach((answer) => this.order.before(answer) === one && this.wanting.delete(answer));
      });
      this.fill();
      return;
    }
    const add = (one: string) => {
      if (!this.copies.has(one)) return;
      this.ticked.add(one);
      this.spans.forEach((s) => s.skip.delete(one));
      if (options.withQuestion && this.kinds.get(one) === "answer") this.wanting.add(one);
    };
    add(id);
    if (options.from && options.from !== id) {
      this.order.between(options.from, id).ids.forEach(add);
      this.spans.push({ from: options.from, to: id, skip: new Set() });
    }
    this.fill();
  }

  private fill() {
    this.spans = this.spans.filter(({ from, to, skip }) => {
      const { ids, whole } = this.order.between(from, to);
      ids.forEach((id) => this.copies.has(id) && !skip.has(id) && this.ticked.add(id));
      return !whole || ids.some((id) => !this.done(id) && !skip.has(id));
    });
    for (const answer of this.wanting) {
      const before = this.order.before(answer);
      if (!before) continue;
      if (this.kinds.get(before) === "prompt" && !this.copies.has(before)) continue;
      if (this.kinds.get(before) === "prompt") this.ticked.add(before);
      this.wanting.delete(answer);
    }
  }

  clear() {
    this.ticked.clear();
    this.spans = [];
    this.wanting.clear();
  }

  get size() {
    return this.ticked.size;
  }

  /** True while something that belongs to the choice has not been loaded by the page. */
  get waiting() {
    if (this.spans.length) return true;
    return [...this.wanting].some((answer) => {
      const before = this.order.before(answer);
      return !!before && this.kinds.get(before) === "prompt";
    });
  }

  get incompleteCode() {
    return [...this.ticked].some(this.cut);
  }

  /** The first ticked message that lacks one of these pictures or part of its code, so that it can be named. */
  firstLacking(failed: PictureRef[]): Section | undefined {
    const ids = new Set(failed.map((p) => p.id));
    return this.chosen().find((c) => c.section.html.includes('data-incomplete=""') || c.pictures.some((p) => ids.has(p.id)))?.section;
  }

  private chosen(): Copy[] {
    return this.order.ids.filter(this.has).map((id) => this.copies.get(id)!);
  }

  get pictureCount() {
    return this.chosen().reduce((n, c) => n + c.pictures.length, 0);
  }

  sections(): Section[] {
    return this.chosen().map((c) => c.section);
  }

  /** The pictures of every ticked message, numbered through the whole document. */
  async pictures(): Promise<Collected> {
    const chosen = this.chosen();
    const parts = await Promise.all(chosen.flatMap((c) => [c.local, collectPictures(c.pictures.filter((p) => !isLocal(p)))]));
    const found = new Map(parts.flatMap((p) => p.assets).map((a) => [a.id, a]));
    const assets: Asset[] = [];
    for (const { id } of chosen.flatMap((c) => c.pictures)) {
      const asset = found.get(id);
      if (asset) assets.push({ ...asset, name: asset.name.replace(/^\d+/, String(assets.length + 1).padStart(2, "0")) });
    }
    return { assets, linked: Object.assign({}, ...parts.map((p) => p.linked)), failed: parts.flatMap((p) => p.failed) };
  }
}
