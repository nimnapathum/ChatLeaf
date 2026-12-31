import type { Part } from "../core/binder";
import { place, render, words, type PictureSource } from "./render";

/** The blocks of a binder. Each one says which part it belongs to, in `data-part`. */
export type Blocks = HTMLElement[];
/** Text of one's own above the parts. */
export const OWN = "own";

const mark = (blocks: Blocks, part: string) => blocks.map((b) => ((b.dataset.part = part), b));

/** A part as blocks: its title, then what was saved, or what someone made of it. */
export function blocksOf(part: Part, picture: PictureSource): Blocks {
  if (part.html !== undefined) return fromHtml(part.html, part.id, picture);
  const head = document.createElement("header");
  head.className = "part-head";
  head.append(Object.assign(document.createElement("h2"), { textContent: part.title || part.sourceName }));
  return mark([head, ...render(part.sections, picture)], part.id);
}

export function fromHtml(html: string, part: string, picture: PictureSource): Blocks {
  const root = document.importNode(new DOMParser().parseFromString(html, "text/html").body, true);
  root.querySelectorAll<HTMLImageElement>("img").forEach((img) => place(img, picture(img.getAttribute("data-asset") ?? "")));
  return mark([...root.children] as Blocks, part);
}

const texts = new WeakMap<HTMLElement, string>();
const keep = (block: HTMLElement, text: string) => (texts.set(block, text), text);
/** What is kept: the blocks without the pictures' data, which has a place of its own. A block never changes, so its text is made once. */
export const toHtml = (blocks: Blocks) => blocks.map((block) => {
  let text = texts.get(block);
  if (text === undefined) {
    const copy = block.cloneNode(true) as HTMLElement;
    for (const el of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) {
      el.removeAttribute("data-piece");
      el.removeAttribute("data-part");
      if (el.tagName === "IMG") el.removeAttribute("src");
    }
    // A picture that did not load today, for example without internet, is tried again next time.
    for (const note of [copy, ...copy.querySelectorAll<HTMLElement>("*")].filter((el) => el.matches(".missing[data-asset]"))) {
      const img = document.createElement("img");
      img.dataset.asset = note.dataset.asset;
      img.alt = note.dataset.alt ?? "";
      if (note === copy) return keep(block, img.outerHTML);
      note.replaceWith(img);
    }
    text = keep(block, copy.outerHTML);
  }
  return text;
}).join("");

/** The blocks of each part, in their order. */
export function groups(blocks: Blocks): Map<string, Blocks> {
  const all = new Map<string, Blocks>();
  for (const block of blocks) {
    const id = block.dataset.part ?? OWN;
    const own = all.get(id);
    if (own) own.push(block);
    else all.set(id, [block]);
  }
  return all;
}

/** Puts a part at another place among the parts. One's own text stays on top. */
export function move(blocks: Blocks, id: string, to: number): Blocks {
  const all = groups(blocks);
  const order = [...all.keys()].filter((k) => k !== OWN && k !== id);
  order.splice(to, 0, id);
  return [...(all.get(OWN) ?? []), ...order.flatMap((k) => all.get(k)!)];
}

const headOf = (blocks: Blocks) => blocks.find((b) => b.matches(".part-head"));
function flat(el: Element | undefined): string {
  if (!el) return "";
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll("br, p, li, .line, td, th, h1, h2, h3, h4, h5, h6").forEach((b) => b.after(" "));
  return words(copy).replace(/\s+/g, " ").trim();
}

/** What the list calls a part, and how its text starts. */
export function nameOfPart(blocks: Blocks): { title: string; start: string } {
  const start = blocks.filter((b) => !b.matches(".part-head")).map(flat).find(Boolean) ?? "";
  return { title: flat(headOf(blocks)) || start.slice(0, 80) || "Part with a picture", start: start.slice(0, 140) };
}

export const day = (date: string) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const link = (url: string, text: string) => Object.assign(document.createElement("a"), { href: url, target: "_blank", rel: "noopener noreferrer", textContent: text });

/**
 * Makes copies ready for the pages: each title with where its part comes from. Parts that follow each other
 * from one chat, with one title, read on as one.
 */
export function compose(copies: Blocks, parts: Map<string, Part>, where: boolean): { own: Blocks; parts: Blocks[] } {
  const all = groups(copies);
  const own = all.get(OWN) ?? [];
  all.delete(OWN);
  const out: Blocks[] = [];
  let before: { title: string; url: string } | undefined;
  for (const [id, blocks] of all) {
    const part = parts.get(id)!;
    const head = headOf(blocks);
    const now = { title: flat(head), url: part.sourceUrl };
    if (head && before?.title === now.title && before.url === now.url) {
      const rest = blocks.filter((b) => b !== head);
      if (rest[0] && !rest[0].matches(".question")) rest.unshift(document.createElement("hr"));
      out.at(-1)!.push(...rest);
      continue;
    }
    if (head) head.dataset.source = part.sourceName;
    if (head && where) {
      const line = document.createElement("p");
      line.append(link(part.sourceUrl, part.sourceName), `, ${day(part.savedAt)}`);
      head.append(line);
    }
    out.push([...blocks]);
    before = now;
  }
  return { own, parts: out };
}

/** The list of sources for the end, each address once. */
export function sources(blocks: Blocks, parts: Map<string, Part>): Blocks {
  const seen = new Set<string>();
  const list = document.createElement("ol");
  list.className = "sources";
  for (const id of groups(blocks).keys()) {
    const part = parts.get(id);
    if (!part || seen.has(part.sourceUrl)) continue;
    seen.add(part.sourceUrl);
    const line = document.createElement("div");
    line.className = "line";
    // The page's own title, also when someone gave the part another one.
    line.append(`${part.title || part.sourceName}. ${part.sourceName}, saved on ${day(part.savedAt)}. `, link(part.sourceUrl, part.sourceUrl.replace(/^https?:\/\//, "")));
    list.appendChild(document.createElement("li")).append(line);
  }
  if (!seen.size) return [];
  const head = document.createElement("header");
  head.className = "part-head";
  head.append(Object.assign(document.createElement("h2"), { textContent: "Sources" }));
  return [head, list];
}
