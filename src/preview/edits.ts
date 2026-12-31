import { colour, markShort, words } from "./render";

/**
 * The document while someone changes it. A piece is the smallest part that can be changed or removed:
 * a paragraph, a heading, one line of a list, a table cell, a block of code, an equation or a picture.
 *
 * Each step replaces only the blocks it touches with changed copies, so undo needs little memory.
 */
const HOLDERS = "header, ul, ol, li, blockquote, section, table, thead, tbody, tfoot, tr";
const ATOMS = ".inline-equation, .equation, .missing";
let last = 0;

type Blocks = HTMLElement[];
/** A new piece that is still empty, and the document without it. */
export type Added = { id: string; without: Blocks };

export class Edits {
  private past: Blocks[] = [];
  private future: Blocks[] = [];
  private added: Added | undefined;

  constructor(public blocks: Blocks) {
    blocks.flatMap(piecesIn).forEach(prepare);
  }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  piece(id: string): HTMLElement | undefined {
    return this.blocks.map((b) => at(b, id)).find(Boolean);
  }

  /** The whole table, list, quote or question that a piece is part of. */
  whole(id: string): HTMLElement | undefined {
    const block = this.blocks.find((b) => at(b, id));
    return block?.matches(HOLDERS) && !block.matches("header") ? block : undefined;
  }

  /** Puts new words into a piece. `join` makes it part of the step before. */
  write(id: string, from: Node, join = false): boolean {
    const piece = this.piece(id);
    if (!piece) return false;
    if (piece.tagName === "PRE") {
      const text = plain(from).replace(/\n+$/, "");
      if (text === piece.textContent?.replace(/\n+$/, "")) return false;
      this.change(id, (p) => {
        const code = p.querySelector("code") ?? p;
        code.textContent = text;
        colour(code as HTMLElement);
      }, join);
      return true;
    }
    const nodes = tidy(from, true);
    const now = document.createElement("div");
    now.append(...nodes.map((n) => n.cloneNode(true)));
    if (now.innerHTML === piece.innerHTML) return false;
    this.change(id, (p) => {
      // Pasted text can hold several paragraphs, with empty lines between them.
      const [first, ...more] = p.tagName === "P" && !p.closest("li") ? paragraphs(nodes) : [nodes];
      p.replaceChildren(...first!);
      p.after(...more.map((part) => fresh("p", part)));
    }, join);
    return true;
  }

  /** Starts a new piece where Enter was pressed. */
  split(id: string, before: Node, after: Node, join: boolean): Added {
    const tail = tidy(after, true);
    const above = !filled(tidy(before, true));
    if (!above) join = this.write(id, before, join) || join;
    const without = this.blocks;
    let added!: HTMLElement;
    this.change(id, (p) => {
      const li = p.parentElement!.closest("li");
      const head = p.closest(".part-head");
      const tag = filled(tail) && !above && !head ? p.tagName.toLowerCase() : "p";
      added = li ? line(above ? [] : tail) : fresh(tag, above ? [] : tail);
      if (!li) return above ? (head ?? p).before(added) : (head ?? p).after(added);
      const item = document.createElement("li");
      item.append(added);
      if (above) return li.before(item);
      while (p.nextSibling) item.append(p.nextSibling); // what stood below stays below
      li.after(item);
    }, join);
    return (this.added = { id: added.dataset.piece!, without });
  }

  /** Adds an empty piece below: a list item in a list, a row in a table, and otherwise a paragraph. */
  add(id: string): Added {
    const without = this.blocks;
    let added!: HTMLElement;
    this.change(id, (p) => {
      const row = p.closest("tr");
      const li = p.parentElement!.closest("li");
      if (row) {
        const next = document.createElement("tr");
        next.append(...[...row.cells].map((cell) => {
          const copy = fresh("td", []);
          copy.className = cell.className;
          return copy;
        }));
        added = next.cells[0]!;
        const body = row.closest("thead") && row.closest("table")!.tBodies[0];
        return body ? body.prepend(next) : row.after(next);
      }
      if (li) {
        added = line([]);
        const item = document.createElement("li");
        item.append(added);
        // The items below an item stay right below it, so they follow the new one.
        const below = [...li.children].slice([...li.children].indexOf(p) + 1);
        if (below.every((k) => k.matches("ul, ol"))) item.append(...below);
        return li.after(item);
      }
      added = fresh("p", []);
      (p.closest(".question, .part-head") ?? p).after(added);
    });
    return (this.added = { id: added.dataset.piece!, without });
  }

  addFirst(): Added {
    const without = this.blocks;
    const added = fresh("p", []);
    this.step([added, ...this.blocks]);
    return (this.added = { id: added.dataset.piece!, without });
  }

  /** Puts the blocks in another order, or leaves some out. */
  arrange = (blocks: Blocks) => this.step(blocks);

  /** Adds blocks that came from outside. They are no step of their own: undo must not take them away. */
  append(blocks: Blocks) {
    blocks.flatMap(piecesIn).forEach(prepare);
    for (const all of new Set([this.blocks, ...this.past, ...this.future, ...(this.added ? [this.added.without] : [])])) all.push(...blocks);
  }

  /** Takes back a new piece in which nothing was written. */
  drop(added: Added) {
    this.blocks = added.without;
    if (this.past.at(-1) === this.blocks) this.past.pop();
  }

  remove(id: string, whole = false) {
    this.change(id, (p, holder) => {
      const top = [...holder.children].find((b) => b.contains(p))!;
      const row = p.closest("tr");
      if (whole) return top.remove();
      if (row) return removeWith(row, holder);
      const li = p.parentElement!.closest("li");
      if (!li) return removeWith(p, holder);
      p.remove();
      // The items below an item stay when only their parent's words are removed.
      const kept = [...li.children];
      if (!kept.every((k) => k.matches("ul, ol"))) return;
      const list = li.parentElement!;
      li.replaceWith(...kept.flatMap((k) => [...k.children]));
      if (!list.children.length) removeWith(list, holder);
    });
  }

  /** Goes a step back or forward, and says which block changed. */
  undo = () => this.travel(this.past, this.future);
  redo = () => this.travel(this.future, this.past);

  private travel(from: Blocks[], to: Blocks[]): number {
    const next = from.pop();
    if (!next) return -1;
    const before = this.blocks;
    to.push(before);
    this.blocks = next;
    const first = next.findIndex((b, i) => b !== before[i]);
    return first < 0 ? next.length - 1 : first;
  }

  private step(blocks: Blocks, join = false) {
    if (!join) this.past.push(this.blocks);
    this.future = [];
    this.blocks = blocks;
  }

  private change(id: string, how: (piece: HTMLElement, holder: HTMLElement) => void, join = false) {
    const index = this.blocks.findIndex((b) => at(b, id));
    if (index < 0) return;
    const holder = document.createElement("div");
    holder.append(this.blocks[index]!.cloneNode(true));
    how(at(holder, id)!, holder);
    holder.querySelectorAll<HTMLElement>(":scope > .question").forEach(markShort);
    const { part } = this.blocks[index]!.dataset;
    if (part) for (const block of holder.children) (block as HTMLElement).dataset.part = part;
    this.step([...this.blocks.slice(0, index), ...([...holder.children] as Blocks), ...this.blocks.slice(index + 1)], join);
  }
}

const at = (block: HTMLElement, id: string) => (block.dataset.piece === id ? block : block.querySelector<HTMLElement>(`[data-piece="${id}"]`) ?? undefined);

function piecesIn(el: HTMLElement): HTMLElement[] {
  const loose = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
  return el.matches(HOLDERS) && el.children.length && !loose ? ([...el.children] as HTMLElement[]).flatMap(piecesIn) : [el];
}

function prepare(piece: HTMLElement) {
  number(piece);
  if (isText(piece) && piece.tagName !== "PRE") piece.replaceChildren(...tidy(piece));
}

const number = (el: HTMLElement) => ((el.dataset.piece = String(++last)), el);

function fresh(tag: string, nodes: Node[]): HTMLElement {
  const el = number(document.createElement(tag));
  el.append(...nodes);
  return el;
}

function line(nodes: Node[]): HTMLElement {
  const el = fresh("div", nodes);
  el.className = "line";
  return el;
}

/** Whether its words can be changed. Equations, lines and pictures can only be removed. */
export const isText = (piece: HTMLElement) => !piece.matches(`${ATOMS}, hr, img`) && (!!words(piece) || !piece.querySelector("img, .missing"));

/** What the buttons call a piece. */
export function nameOf(piece: HTMLElement): string {
  if (piece.closest(".part-head")) return "title";
  if (piece.closest("tr")) return "row";
  if (piece.parentElement?.closest("li")) return "item";
  if (piece.matches(".equation")) return "equation";
  if (piece.matches("pre")) return "code";
  if (piece.matches("hr")) return "line";
  if (/^H\d$/.test(piece.tagName)) return "heading";
  return isText(piece) ? "paragraph" : "picture";
}

export const nameOfWhole = (block: HTMLElement) => (block.matches("table") ? "table" : block.matches("ul, ol") ? "list" : block.matches("blockquote") ? "quote" : "question");

/** Removes an element, and what is empty without it. */
function removeWith(el: Element, holder: HTMLElement) {
  const parent = el.parentElement!;
  el.remove();
  if (parent !== holder && !parent.children.length && !parent.textContent!.trim()) removeWith(parent, holder);
}

const filled = (nodes: Node[]) => nodes.some((n) => !!n.textContent?.trim() || (n instanceof Element && (n.matches("img") || !!n.querySelector("img"))));

/** The text with its line breaks. */
function plain(from: Node): string {
  const copy = from.cloneNode(true) as ParentNode & Node;
  copy.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  return copy.textContent ?? "";
}

/** Takes out what browsers leave behind while someone types. In typed text, a line break is meant. */
function tidy(from: Node, typed = false): Node[] {
  const root = document.createElement("div");
  root.append(...[...from.childNodes].map((n) => n.cloneNode(true)));
  root.querySelectorAll<HTMLElement>("[contenteditable]").forEach((el) => el.removeAttribute("contenteditable"));
  root.querySelectorAll("span:not([class]), font").forEach((el) => !el.closest(ATOMS) && el.replaceWith(...el.childNodes));
  root.normalize();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) if (!walker.currentNode.parentElement!.closest(`${ATOMS}, pre`)) texts.push(walker.currentNode as Text);
  for (const text of texts) {
    const lines = (typed ? text.data.split("\n") : [text.data]).map((l) => l.replace(/[ \t\r\n\f]+/g, " "));
    text.replaceWith(...lines.flatMap((l, i) => (i ? [document.createElement("br"), l] : [l])));
  }
  // A line of only spaces is an empty line.
  if (typed) root.querySelectorAll("br").forEach((br) => { const next = br.nextSibling; if (next instanceof Text && !next.data.trim() && next.nextSibling?.nodeName === "BR") next.remove(); });
  root.normalize();
  // Formatting without words, such as bold with all its text deleted.
  root.querySelectorAll("strong, em, del, sub, sup, a, code").forEach((el) => !el.closest(ATOMS) && !filled([el]) && el.replaceWith(...(el.textContent ? [" "] : [])));
  const blank = (n: Node | null) => !!n && (n.nodeName === "BR" || (n.nodeType === Node.TEXT_NODE && !n.textContent!.trim()));
  while (blank(root.firstChild)) root.firstChild!.remove();
  while (blank(root.lastChild)) root.lastChild!.remove();
  if (root.firstChild instanceof Text) root.firstChild.data = root.firstChild.data.trimStart();
  if (root.lastChild instanceof Text) root.lastChild.data = root.lastChild.data.trimEnd();
  return [...root.childNodes];
}

function paragraphs(nodes: Node[]): Node[][] {
  const parts: Node[][] = [[]];
  nodes.forEach((n, i) => {
    if (n.nodeName === "BR" && nodes[i + 1]?.nodeName === "BR") parts.push([]);
    else if (n.nodeName !== "BR" || parts.at(-1)!.length) parts.at(-1)!.push(n);
  });
  return parts.filter(filled).length ? parts.filter(filled) : [nodes];
}
