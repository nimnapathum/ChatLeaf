import { isText, nameOf, nameOfWhole, type Added, type Edits } from "./edits";

export type EditState = { undo: boolean; redo: boolean; whole: string };
type Spot = { from: number; to: number };
type Parts = {
  desk: HTMLElement;
  sheets: HTMLElement;
  /** The two buttons in the margin, beside the chosen piece. */
  tools: HTMLElement;
  edits: Edits;
  /** Undo works with the keyboard at any time, not only while the text is being edited. */
  always?: boolean;
  draw: () => void;
  /** Called for a click on the title, which has a field of its own. */
  title: () => void;
  show: (state: EditState) => void;
  say: (words: string) => void;
};

/**
 * Changing the text on the pages themselves. Someone types in the piece on the sheet; when they are
 * done, the words go to the document and the pages are made again. A sheet grows while its text does.
 */
export class Editor {
  on = false;
  private chosen = "";
  /** The element that takes the typing. */
  private host: HTMLElement | undefined;
  private added: Added | undefined;
  private typed = false;
  /** This turn of typing already has a step of its own to undo. */
  private stepped = false;

  constructor(private p: Parts) {
    const { sheets, tools, desk } = p;
    sheets.addEventListener("mousedown", this.press);
    sheets.addEventListener("keydown", this.key);
    sheets.addEventListener("input", () => { this.typed = true; this.blank(); this.tell(); this.place(); });
    sheets.addEventListener("focusout", () => setTimeout(() => {
      // Going to another window keeps the piece active, so typing can go on.
      if (this.host && document.activeElement !== this.host) this.finish();
    }));
    sheets.addEventListener("focusin", (e) => {
      const id = (e.target as HTMLElement).dataset.piece;
      if (this.on && !this.host && id && id !== this.chosen) this.choose(id);
    });
    sheets.addEventListener("click", (e) => { if (this.on && (e.target as Element).closest("[data-piece] a")) e.preventDefault(); });
    tools.addEventListener("mousedown", (e) => e.preventDefault()); // the piece keeps the caret
    const [add, remove] = tools.querySelectorAll("button");
    add!.addEventListener("click", this.add);
    // A double click must not remove the next piece as well.
    remove!.addEventListener("click", (e) => { if (e.detail < 2) this.remove(); });
    const aim = (on: boolean) => () => this.parts(this.chosen).forEach((el) => (el.closest("tr") ?? el).classList.toggle("going", on));
    for (const type of ["pointerenter", "focus"]) remove!.addEventListener(type, aim(true));
    for (const type of ["pointerleave", "blur"]) remove!.addEventListener(type, aim(false));
    desk.addEventListener("scroll", this.place);
    document.addEventListener("keydown", (e) => {
      const key = e.key.toLowerCase();
      if (!(this.on || this.p.always) || !(e.metaKey || e.ctrlKey) || e.altKey || !["z", "y"].includes(key)) return;
      if (this.host ? this.typed : (e.target as Element).matches("[type=text], select")) return; // the browser undoes typing
      e.preventDefault();
      this.travel(key === "y" || e.shiftKey ? "redo" : "undo");
    });
  }

  turn(on: boolean) {
    this.finish();
    this.on = on;
    document.body.classList.toggle("editing", on);
    this.choose("");
  }

  /** Before the pages are made again. Returns what brings the choice and the caret back. */
  pause(): () => void {
    const spot = this.host && this.caret();
    const { added, host } = this;
    if (this.host) this.stepped = this.p.edits.write(this.chosen, this.host, this.stepped || !!added) || this.stepped;
    this.host = undefined;
    return () => {
      if (!spot || !host) return this.dress();
      // The document drops a space at the end, but someone who is typing still needs it.
      const same = host.tagName !== "CODE" && host.textContent?.trim() === this.p.edits.piece(this.chosen)?.textContent?.trim();
      this.begin(this.chosen, spot, { added, stepped: this.stepped, typed: this.typed, ...(same && { nodes: [...host.childNodes] }) });
    };
  }

  /** Puts the words typed so far into the document, while typing goes on. */
  store() {
    // Pasted paragraphs become pieces of their own, which has to wait for the end.
    if (!this.host || /\n\s*\n/.test(this.host.innerText) && this.host.tagName === "P") return;
    this.stepped = this.p.edits.write(this.chosen, this.host, this.stepped || !!this.added) || this.stepped;
  }

  /** Ends the typing, and makes the pages again. */
  finish = () => {
    const { host, added, chosen: id } = this;
    if (!host) return;
    const { edits } = this.p;
    this.host = this.added = undefined;
    const empty = !host.textContent?.trim() && !host.querySelector("img, .inline-equation");
    if (!empty || edits.piece(id)?.matches("td, th")) edits.write(id, host, this.stepped || !!added);
    else {
      if (added) edits.drop(added);
      else edits.remove(id);
      this.chosen = "";
    }
    this.p.draw();
  };

  add = () => {
    const id = this.chosen;
    this.finish();
    if (this.p.edits.piece(id)) this.start(this.p.edits.add(id));
  };

  addFirst = () => {
    this.finish();
    this.start(this.p.edits.addFirst());
  };

  remove = (whole = false) => {
    const id = this.chosen;
    this.finish();
    const { edits } = this.p;
    const piece = edits.piece(id);
    if (!piece) return;
    const name = whole ? nameOfWhole(edits.whole(id)!) : nameOf(piece);
    const order = this.order();
    const index = order.indexOf(id);
    edits.remove(id, whole);
    // The next one is chosen, so that several can go one after another.
    this.chosen = order.slice(index).find((i) => edits.piece(i)) ?? order.slice(0, index).findLast((i) => edits.piece(i)) ?? "";
    this.p.draw();
    this.choose(this.chosen, true);
    this.p.say(`${name[0]!.toUpperCase()}${name.slice(1)} removed`);
  };

  travel(way: "undo" | "redo") {
    this.finish();
    const block = this.p.edits[way]();
    if (block < 0) return;
    this.chosen = "";
    this.p.draw();
    this.p.sheets.querySelector(`[data-block="${block}"]`)?.scrollIntoView({ block: "nearest" });
    this.p.say(way === "undo" ? "Undone" : "Done again");
  }

  /** Puts the buttons in the margin beside the piece, or at the top while a long piece runs past the window. */
  place = () => {
    const { tools, desk } = this.p;
    const piece = this.on ? this.parts(this.chosen)[0] : undefined;
    tools.hidden = !piece;
    if (!piece) return;
    const box = piece.getBoundingClientRect();
    const window = desk.getBoundingClientRect();
    const lowest = Math.max(box.top, box.bottom - tools.offsetHeight);
    const top = Math.min(Math.max(box.top - 4, window.top + 8), lowest);
    tools.style.top = `${top - window.top + desk.scrollTop}px`;
    tools.style.left = `${piece.closest(".flow")!.getBoundingClientRect().right - window.left + desk.scrollLeft + 8}px`;
  };

  private start(added: Added) {
    this.p.draw();
    this.begin(added.id, { from: 0, to: 0 }, { added, stepped: false, typed: false });
  }

  private parts = (id: string) => (id ? [...this.p.sheets.querySelectorAll<HTMLElement>(`[data-piece="${id}"]`)] : []);
  private order = () => [...new Set([...this.p.sheets.querySelectorAll<HTMLElement>("[data-piece]")].map((el) => el.dataset.piece!))];

  private press = (e: MouseEvent) => {
    if (!this.on || e.button) return;
    const target = e.target as Element;
    if (this.host?.contains(target)) return;
    const piece = target.closest<HTMLElement>("[data-piece]") ?? target.closest("li, .question, blockquote")?.querySelector<HTMLElement>("[data-piece]");
    if (!piece) {
      if (!target.closest(".doc-head h1")) return this.finish(), this.choose("");
      e.preventDefault();
      this.finish();
      return this.p.title();
    }
    e.preventDefault();
    // The place in the words is found first, because ending other typing can move everything.
    const spot = this.spotAt(piece, e.clientX, e.clientY);
    const id = piece.dataset.piece!;
    this.finish();
    this.open(id, { from: spot, to: spot });
  };

  private open(id: string, spot: Spot) {
    const piece = this.p.edits.piece(id);
    if (!piece) return this.choose("");
    if (isText(piece)) this.begin(id, spot);
    else this.choose(id, true);
  }

  private begin(id: string, spot: Spot, more: { added?: Added | undefined; stepped: boolean; typed: boolean; nodes?: Node[] } = { stepped: false, typed: false }) {
    const source = this.p.edits.piece(id);
    const all = this.parts(id);
    const view = all.find((el) => !el.classList.contains("continued")) ?? all[0];
    if (!source || !view) return;
    // A paragraph that goes on to the next page is whole again while it changes.
    all.filter((el) => el !== view && el.classList.contains("continued")).forEach((el) => el.remove());
    view.replaceChildren(...(more.nodes ?? [...source.childNodes]).map((n) => n.cloneNode(true)));
    view.querySelectorAll<HTMLElement>(".inline-equation, .missing").forEach((el) => (el.contentEditable = "false"));
    view.closest(".sheet")!.classList.add("growing");
    view.classList.add("typing");
    const host = (view.tagName === "PRE" && view.querySelector<HTMLElement>("code")) || view;
    host.contentEditable = "plaintext-only";
    host.spellcheck = view.tagName !== "PRE";
    host.setAttribute("role", "textbox");
    host.setAttribute("aria-multiline", "true");
    host.setAttribute("aria-label", `Change this ${nameOf(source)}`);
    this.choose(id);
    [this.host, this.added, this.stepped, this.typed] = [host, more.added, more.stepped, more.typed];
    host.focus({ preventScroll: true });
    this.setCaret(spot);
    this.blank();
    const caret = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0).getBoundingClientRect() : undefined;
    const desk = this.p.desk.getBoundingClientRect();
    const box = caret?.height ? caret : view.getBoundingClientRect();
    if (box.top < desk.top + 20 || Math.min(box.bottom, box.top + 40) > desk.bottom - 20) this.p.desk.scrollTop += box.top - desk.top - desk.height / 3;
    this.place();
  }

  /** Marks the chosen piece. Without one, the first can be reached with the Tab key. */
  private choose(id: string, focus = false) {
    this.chosen = id;
    this.dress();
    if (!focus) return;
    const piece = this.parts(id)[0];
    piece?.focus({ preventScroll: true });
    piece?.scrollIntoView({ block: "nearest" });
  }

  private dress() {
    const { sheets, edits, tools } = this.p;
    const chosen = this.on ? edits.piece(this.chosen) : undefined;
    if (!chosen) this.chosen = "";
    if (this.on) {
      const all = [...sheets.querySelectorAll<HTMLElement>("[data-piece]")];
      const tab = this.chosen ? this.parts(this.chosen)[0] : all[0];
      for (const el of all) {
        el.tabIndex = el === tab ? 0 : -1;
        el.classList.toggle("chosen", el.dataset.piece === this.chosen);
        el.classList.toggle("fixed", !isText(el));
      }
      sheets.querySelectorAll<HTMLElement>("[data-piece] a").forEach((a) => (a.tabIndex = -1));
    } else sheets.querySelectorAll("[data-piece]").forEach((el) => { el.removeAttribute("tabindex"); el.classList.remove("chosen"); });
    const name = chosen && nameOf(chosen);
    if (name) {
      const [add, remove] = tools.querySelectorAll("button");
      add!.setAttribute("aria-label", name === "row" ? "Add a row below" : name === "item" ? "Add an item below" : "Add text below");
      remove!.setAttribute("aria-label", `Remove this ${name}`);
    }
    this.tell();
    this.place();
  }

  private tell() {
    const { edits, show } = this.p;
    const whole = this.on && edits.whole(this.chosen);
    show({ undo: edits.canUndo || (!!this.host && this.typed), redo: edits.canRedo, whole: whole ? nameOfWhole(whole) : "" });
  }

  private key = (e: KeyboardEvent) => {
    if (!this.on || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const { edits } = this.p;
    const id = this.chosen;
    const order = () => { const all = this.order(); const i = all.indexOf(id); return { before: all[i - 1], after: all[i + 1] }; };
    const does = (act: () => void) => { e.preventDefault(); act(); };

    if (!this.host) {
      if (!id || (e.target as HTMLElement).dataset.piece !== id) return;
      const { before, after } = order();
      if (e.key === "ArrowUp" && before) does(() => this.choose(before, true));
      else if (e.key === "ArrowDown" && after) does(() => this.choose(after, true));
      else if (e.key === "Enter") does(() => this.open(id, { from: Infinity, to: Infinity }));
      else if ((e.key === "Delete" || e.key === "Backspace") && !e.repeat) does(() => this.remove());
      return;
    }
    const cell = !!this.host.closest("td, th");
    const empty = !this.host.textContent?.trim() && !this.host.querySelector("img, .inline-equation");
    if (e.key === "Escape") does(() => { this.finish(); this.choose(this.chosen, true); });
    else if (e.key === "Enter" && !e.shiftKey && !cell && !this.host.closest("pre")) does(() => (empty ? (this.finish(), this.choose("")) : this.split()));
    else if (e.key === "Backspace" && empty && !cell) {
      const { before } = order();
      does(() => { this.finish(); if (before && edits.piece(before)) this.open(before, { from: Infinity, to: Infinity }); });
    }
  };

  private split() {
    const host = this.host!;
    const range = getSelection()!.getRangeAt(0);
    range.deleteContents();
    const rest = document.createRange();
    rest.setStart(range.startContainer, range.startOffset);
    rest.setEnd(host, host.childNodes.length);
    const after = rest.extractContents();
    const joined = this.stepped || !!this.added;
    this.host = this.added = undefined;
    this.start(this.p.edits.split(this.chosen, host, after, joined));
  }

  /** Shows a hint while there are no words. */
  private blank() {
    this.host?.classList.toggle("blank", !this.host.textContent && !this.host.querySelector("img, .inline-equation"));
  }

  private caret(): Spot {
    const selection = getSelection();
    if (!selection?.rangeCount || !this.host!.contains(selection.anchorNode)) return { from: Infinity, to: Infinity };
    const now = selection.getRangeAt(0);
    const count = (node: Node, offset: number) => {
      const range = document.createRange();
      range.setStart(this.host!, 0);
      range.setEnd(node, offset);
      return range.toString().length;
    };
    return { from: count(now.startContainer, now.startOffset), to: count(now.endContainer, now.endOffset) };
  }

  private setCaret({ from, to }: Spot) {
    const host = this.host!;
    const range = document.createRange();
    const put = (at: number, set: (node: Node, offset: number) => void) => {
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      let node: Node = host;
      let offset = host.childNodes.length;
      while (walker.nextNode()) {
        const { length } = walker.currentNode as Text;
        const fixed = walker.currentNode.parentElement!.closest("[contenteditable=false]");
        if (at <= length) {
          if (fixed) [node, offset] = [fixed.parentNode!, [...fixed.parentNode!.childNodes].indexOf(fixed) + 1];
          else [node, offset] = [walker.currentNode, at];
          break;
        }
        at -= length;
        if (!fixed) [node, offset] = [walker.currentNode, length];
        else [node, offset] = [fixed.parentNode!, [...fixed.parentNode!.childNodes].indexOf(fixed) + 1];
      }
      set(node, offset);
    };
    put(from, (n, o) => range.setStart(n, o));
    put(to, (n, o) => range.setEnd(n, o));
    const selection = getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  /** How many letters of the whole piece stand before a point on the screen. */
  private spotAt(piece: HTMLElement, x: number, y: number): number {
    const found = document.caretPositionFromPoint?.(x, y);
    const inside = found && piece.contains(found.offsetNode);
    const range = document.createRange();
    range.selectNodeContents(piece);
    if (inside) range.setEnd(found.offsetNode, found.offset);
    let letters = range.toString().length;
    if (!piece.classList.contains("continued")) return letters;
    for (const part of this.parts(piece.dataset.piece!)) {
      if (part === piece) break;
      letters += part.textContent!.length;
    }
    return letters;
  }
}
