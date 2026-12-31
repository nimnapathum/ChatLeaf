import type { SectionRef, SiteAdapter } from "../adapters/types";
import type { ExportDoc } from "../core/export-doc";
import { loadCode } from "../core/load-code";
import { toMarkdown } from "../core/markdown";
import { richText } from "../core/rich-text";
import { bookmark } from "../core/scrolling";
import { download, markdownFile } from "../core/save";
import { scrollThrough, type Spot } from "../core/scroll-through";
import { Selection, type Look } from "../core/selection";
import { addToBinder } from "./bind";
import { ICONS } from "./icons";
import type { Box, Panel } from "./panel";
import { boxOf, copyAndTell, join, losses, plural } from "./shared";

/** Choosing several messages: a tick beside each one, crop marks around the ticked ones, and a bar to save them. */
export class Chooser {
  private selection = new Selection();
  private refs: SectionRef[] = [];
  private lookedAt = 0;
  private ticks = new Map<string, HTMLLabelElement>();
  private last?: string;
  private withQuestion = true;
  private timer = 0;
  private waitingFrame = false;
  private path = "";
  private bar: HTMLElement;
  private stage: HTMLElement;
  private layer: HTMLElement;
  private menu: HTMLElement;
  /** Set while Select all is scrolling. */
  private collecting?: AbortController;
  /** Set while the rest of some long code is loading. */
  private filling?: AbortController;
  /** Messages whose code never loaded completely. Trying once is enough while collecting. */
  private hopeless = new Set<string>();
  /** The page lists messages before they load, so their number is known. */
  private countable = false;
  private writing = new Set<string>();
  /** What Select all found, until the ticks change. */
  private result = "";
  active = false;

  constructor(private site: SiteAdapter, private panel: Panel, private openPreview: (doc: ExportDoc) => Promise<void>) {
    const root = panel.root;
    this.stage = root.appendChild(document.createElement("div"));
    this.stage.className = "stage chosen";
    this.layer = root.appendChild(document.createElement("div"));
    this.layer.className = "ticks";
    this.layer.setAttribute("role", "group");
    this.layer.setAttribute("aria-label", "Messages to save");
    this.bar = root.appendChild(document.createElement("section"));
    this.bar.className = "bar";
    this.bar.setAttribute("aria-label", "Save the ticked messages");
    this.bar.innerHTML = `<div class="count" role="status"><strong></strong><span></span></div>
      <div class="collecting"><div class="track" role="progressbar" aria-label="Collecting messages" aria-valuemin="0" aria-valuemax="100"><i></i></div>
        <button type="button" class="second" data-do="halt">Stop</button></div>
      <button type="button" class="all" data-do="all" title="Scrolls through the chat and ticks every message">Select all</button>
      <div class="buttons"><button type="button" class="primary" data-do="preview"><span>Preview PDF</span></button>
      <button type="button" class="second" data-do="save"><span>Save Markdown</span></button>
      <div class="more"><button type="button" class="icon" data-do="more" aria-label="More options" title="More options" aria-haspopup="true" aria-expanded="false">${ICONS.more}</button>
        <div class="menu" hidden><button type="button" data-do="bind">Add to binder</button><button type="button" data-do="rich">Copy with formatting</button><button type="button" data-do="copy">Copy as Markdown</button><button type="button" data-do="clear">Untick all</button>
        <label class="switch"><span>Tick the question with each answer</span><input type="checkbox" role="switch" checked></label></div></div>
      <button type="button" class="icon" data-do="stop" aria-label="Stop choosing" title="Stop choosing (Esc)">${ICONS.close}</button></div>`;
    this.menu = this.bar.querySelector(".menu")!;
    this.bar.hidden = this.stage.hidden = this.layer.hidden = true;

    this.bar.addEventListener("click", (e) => this.act((e.target as Element).closest<HTMLElement>("[data-do]"), e.detail === 0));
    this.bar.querySelector("input")!.addEventListener("change", (e) => (this.withQuestion = (e.target as HTMLInputElement).checked));
    root.addEventListener("pointerdown", (e) => {
      if (!(e.target as Element).closest(".more")) this.showMenu(false);
    });
    document.addEventListener("pointerdown", (e) => {
      if (!e.composedPath().includes(panel.host)) this.showMenu(false);
    }, true);
    document.addEventListener("scroll", () => this.schedule(), { passive: true, capture: true });
    addEventListener("resize", () => this.schedule());
    // Two hands on the same page would fight. Stop gives it back.
    for (const type of ["wheel", "touchmove"]) document.addEventListener(type, (e) => (this.collecting || this.filling) && e.cancelable && e.preventDefault(), { passive: false, capture: true });
    document.addEventListener("keydown", (e) => {
      const typing = (e.target as Element | null)?.closest?.("input, textarea, [contenteditable='true']");
      if (!this.active || e.key !== "Escape" || !!typing || e.composedPath().includes(panel.host)) return;
      e.preventDefault();
      e.stopPropagation();
      this.back();
    }, true);
    for (const part of [this.layer, this.bar]) part.addEventListener("keydown", (e) => this.travel(e));
    panel.home = () => (this.active ? this.button("preview") : undefined);
    panel.onEscape = () => {
      if (!this.active) return false;
      if (this.menu.hidden) this.back();
      else {
        this.showMenu(false);
        this.button("more").focus();
      }
      return true;
    };
  }

  private button = (name: string) => this.bar.querySelector<HTMLButtonElement>(`[data-do="${name}"]`)!;

  /** Esc: first stops the scrolling, then the choosing. */
  private back() {
    if (this.collecting) this.collecting.abort();
    else if (this.filling) this.filling.abort();
    else this.stop(undefined, true);
  }

  /** Moves the keyboard to the first message in view. */
  focus(id?: string) {
    const view = this.site.view();
    const first = this.refs.find((r) => this.ticks.has(r.id) && !r.writing && (id ? r.id === id : boxOf(r.parts).bottom > view.top + 40));
    (this.ticks.get(first?.id ?? "")?.querySelector("input") ?? this.button("stop")).focus({ preventScroll: true });
  }

  /** The ticks are not part of the page, so its own scrolling keys do not reach the chat from here. */
  private travel(e: KeyboardEvent) {
    if (this.collecting || this.filling || !this.menu.hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    const view = this.site.view();
    const height = view.bottom - view.top;
    const far = { PageUp: -0.85 * height, PageDown: 0.85 * height, Home: -1e9, End: 1e9 }[e.key];
    const way = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    const from = [...this.ticks].find(([, label]) => label.contains(e.target as Node))?.[0];
    if (far) this.scrollBy(far);
    else if (way && from) this.moveTo(from, way);
    else return;
    e.preventDefault();
  }

  private scrollBy(distance: number) {
    this.site.scroller().scrollBy({ top: distance, behavior: "instant" });
  }

  /** Up and Down go from message to message, and take the chat along. */
  private moveTo(from: string, way: 1 | -1, again = true) {
    this.look(true);
    const at = this.refs.findIndex((r) => r.id === from);
    if (at < 0) return;
    const next = (way > 0 ? this.refs.slice(at + 1) : this.refs.slice(0, at).reverse()).find((r) => r.id && r.loaded && !r.writing);
    const view = this.site.view();
    if (!next) {
      // Not on the page yet. Going a little further loads it.
      this.scrollBy(way * (view.bottom - view.top) * 0.6);
      if (again) setTimeout(() => this.active && this.moveTo(from, way, false), 150);
      return;
    }
    const { top } = boxOf(next.parts);
    if (top < view.top + 8 || top > view.bottom - this.bar.offsetHeight - 60) this.scrollBy(top - view.top - 60);
    this.look(true);
    this.place();
    this.focus(next.id);
  }

  /** `first` is ticked at once when choosing starts from an answer. */
  start(first?: SectionRef, withQuestion = true) {
    if (!this.active) {
      this.selection = new Selection();
      this.last = undefined;
      this.result = "";
      this.countable = false;
      this.writing.clear();
      this.hopeless.clear();
    }
    this.open();
    if (first) this.set(first.id, true, false, withQuestion);
    this.focus(first?.id);
  }

  private open() {
    this.panel.hide();
    this.active = true;
    this.path = location.pathname;
    this.bar.hidden = this.stage.hidden = this.layer.hidden = false;
    this.look(true);
    this.place();
    this.draw();
    clearInterval(this.timer);
    // The page changes without scrolling too: answers finish, pictures load, menus open.
    this.timer = window.setInterval(() => {
      if (location.pathname !== this.path) return this.stop("You opened another chat.");
      this.look();
      this.place();
    }, 300);
  }

  /** `byKey` keeps the keyboard within reach of Undo. */
  stop(reason?: string, byKey = false) {
    if (!this.active) return;
    const hadKeyboard = this.panel.hasFocus;
    const kept = { selection: this.selection, last: this.last, result: this.result };
    this.collecting?.abort();
    this.filling?.abort();
    this.active = false;
    clearInterval(this.timer);
    this.showMenu(false);
    this.bar.hidden = this.stage.hidden = this.layer.hidden = true;
    this.layer.replaceChildren();
    this.ticks.clear();
    this.refs = [];
    this.panel.lift = 0;
    this.panel.messagesIn(this.site.view());
    this.selection = new Selection(); // the copies are dropped here
    if (reason) this.panel.note("Stopped choosing", reason);
    else if (kept.selection.size) {
      this.panel.note(`${plural(kept.selection.size, "message")} unticked`, "", { label: "Undo", run: () => {
        Object.assign(this, kept);
        this.open();
        this.button("preview").focus({ preventScroll: true });
      } }, byKey);
      if (byKey) return;
    }
    if (hadKeyboard) this.panel.leave();
  }

  private schedule() {
    if (!this.active || this.waitingFrame) return;
    this.waitingFrame = true;
    requestAnimationFrame(() => {
      this.waitingFrame = false;
      if (!this.active) return;
      this.look();
      this.place();
    });
  }

  /** Copies what is on the page now, because it may be gone after the next scroll. */
  private look(now = false, again = false) {
    if (!now && Date.now() - this.lookedAt < 90) return;
    this.lookedAt = Date.now();
    this.refs = this.site.listSections();
    const scrolled = this.site.scroller().scrollTop;
    for (const { id, loaded, writing } of this.refs) {
      if (id && !loaded) this.countable = true;
      if (writing) this.writing.add(id);
      else if (loaded) this.writing.delete(id);
    }
    const before = this.selection.size;
    const waited = this.selection.waiting;
    this.selection.look(this.refs.map((ref): Look | null => (ref.id ? {
        id: ref.id,
        at: (ref.parts.length ? boxOf(ref.parts) : ref.element.getBoundingClientRect()).top + scrolled,
        kind: ref.kind,
        mark: ref.loaded && !ref.writing ? markOf(ref) : undefined,
        read: () => this.site.readSection(ref, this.selection.codes),
      } : null)), again);
    if (before !== this.selection.size || waited !== this.selection.waiting) this.draw();
  }

  /** Scrolls through the chat and ticks every message. */
  private async collectAll() {
    if (this.collecting) return;
    const stop = (this.collecting = new AbortController());
    const { selection } = this;
    this.result = "";
    this.layer.inert = true;
    this.bar.classList.add("busy");
    this.part(0);
    this.button("halt").focus({ preventScroll: true });
    let ending: "done" | "stopped" | "failed" = "done";
    try {
      const reached = await scrollThrough({
        scroller: this.site.scroller(),
        view: () => this.site.view(),
        olderWait: this.site.olderWait,
        look: () => this.spots(selection),
        keep: async (ids) => {
          await selection.keep(ids);
          await this.fill(ids.filter((id) => !this.hopeless.has(id)), stop.signal);
          await selection.keep(ids);
        },
        progress: (part) => this.part(part),
        signal: stop.signal,
      }, () => selection.missing);
      if (!reached) ending = "failed";
    } catch (error) {
      ending = stop.signal.aborted ? "stopped" : "failed";
      if (ending === "failed") console.error("ChatLeaf:", error);
    }
    this.collecting = undefined;
    this.layer.inert = false;
    this.bar.classList.remove("busy");
    if (!this.active || selection !== this.selection) return; // choosing ended meanwhile
    if (ending === "done") selection.expectAll();
    const writing = [...this.writing].some((id) => !selection.canTick(id));
    this.result = ending !== "done" ? `${ending === "stopped" ? "Stopped" : "The page stopped scrolling"} before the end. Press Select all to try again.`
      : [
        "That is the whole chat.",
        writing ? "The answer still being written is left out." : "",
        selection.unreadable ? `${plural(selection.unreadable, "message")} could not be read.` : "",
      ].filter(Boolean).join(" ");
    this.place();
    this.draw();
    const { activeElement } = this.panel.root.getRootNode() as ShadowRoot;
    if (!activeElement || activeElement === this.button("halt")) this.button(ending === "done" ? "preview" : "all").focus({ preventScroll: true });
  }

  /** Scrolls through code that is only partly on the page, and comes back. */
  private async fill(ids: string[], signal: AbortSignal): Promise<void> {
    const { selection } = this;
    const find = (id: string) => this.refs.find((r) => r.id === id);
    for (const id of ids.filter(selection.cut)) {
      const scroller = this.site.scroller();
      const goBack = bookmark(scroller, () => {
        this.look(true);
        const ref = find(id);
        return ref && boxOf(ref.parts).top;
      });
      try {
        const whole = await loadCode({
          scroller,
          view: () => this.site.view(),
          look: () => {
            if (!this.active || selection !== this.selection) return "gone";
            this.look(true);
            const ref = find(id);
            return ref ? this.site.codeGap(ref, selection.codes) : "gone";
          },
          back: goBack,
          signal,
        });
        if (!whole) this.hopeless.add(id);
      } finally {
        await goBack();
      }
    }
  }

  private spots(selection: Selection): Spot[] {
    if (!this.active || selection !== this.selection) return [];
    this.look(true);
    selection.tickAll();
    this.draw();
    return this.refs.map((ref) => {
      const { top, bottom } = ref.parts.length ? boxOf(ref.parts) : ref.element.getBoundingClientRect();
      return { id: ref.id, top, bottom, ready: ref.writing || (!!ref.id && selection.ready(ref.id)) };
    });
  }

  private part(part: number) {
    const track = this.bar.querySelector<HTMLElement>(".track")!;
    track.setAttribute("aria-valuenow", String(Math.round(part * 100)));
    track.querySelector("i")!.style.transform = `scaleX(${part})`;
  }

  private place() {
    const view = this.site.view();
    // The page may have removed some since the last look. Those have no place any more.
    const shown = this.refs.filter((r) => r.id && r.loaded && r.element.isConnected && r.parts.every((p) => p.isConnected));
    if (shown[0]) this.panel.followTheme(shown[0].parts.at(-1)!);
    const left = Math.min(...shown.map((r) => Math.min(boxOf(r.parts).left, r.element.getBoundingClientRect().left)));
    const beside = left - 48 >= view.left;

    Object.assign(this.stage.style, { left: `${view.left}px`, top: `${view.top}px`, width: `${view.right - view.left}px`, height: `${Math.max(0, view.bottom - view.top)}px` });
    const marks: HTMLElement[] = [];
    const used = new Set<string>();
    for (const ref of shown) {
      const box = boxOf(ref.parts);
      if (box.bottom < view.top || box.top > view.bottom) continue;
      const tick = this.tickFor(ref);
      used.add(ref.id);
      // Beside the message when there is room, otherwise just above it.
      const start = beside ? box.top - 8 : box.top - 40;
      // Beside the message it stays in view while a long answer scrolls. Above it, that would cover the text.
      const y = Math.round(beside ? Math.min(Math.max(start, view.top + 4), box.bottom - 36) : start);
      tick.style.left = `${Math.round(beside ? left - 54 : Math.max(view.left + 2, left - 12))}px`;
      tick.style.top = `${y}px`;
      tick.style.visibility = y < view.top - 8 || y > view.bottom - 34 ? "hidden" : "visible";
      if (!this.selection.has(ref.id)) continue;
      const mark = document.createElement("div");
      mark.className = "marks";
      const around = boxOf(ref.outline ?? ref.parts);
      const gap = ref.outline ? 7 : 11;
      Object.assign(mark.style, { left: `${around.left - view.left - gap}px`, top: `${around.top - view.top - gap}px`, width: `${around.right - around.left + gap * 2}px`, height: `${around.bottom - around.top + gap * 2}px` });
      marks.push(mark);
    }
    this.stage.replaceChildren(...marks);
    const active = (this.layer.getRootNode() as ShadowRoot).activeElement;
    let lost: { label: HTMLElement; above: boolean } | undefined;
    for (const [id, el] of this.ticks) {
      if (used.has(id) && el.style.visibility !== "hidden") continue;
      if (el.contains(active)) lost = { label: el, above: el.getBoundingClientRect().top < (view.top + view.bottom) / 2 };
      if (used.has(id)) continue;
      el.remove();
      this.ticks.delete(id);
    }
    if (lost) {
      // The ticked message scrolled away. Its nearest neighbour takes the keyboard, or it would be lost.
      const left = [...this.layer.querySelectorAll<HTMLInputElement>("input:enabled")].filter((i) => i.parentElement !== lost!.label && i.parentElement!.style.visibility !== "hidden");
      (left.at(lost.above ? 0 : -1) ?? this.button("stop")).focus({ preventScroll: true });
    }
    this.placeBar(view);
  }

  private placeBar(view: Box) {
    this.bar.style.left = `${(view.left + view.right) / 2}px`;
    this.bar.style.maxWidth = `${view.right - view.left - 24}px`;
    const up = Math.max(20, innerHeight - view.bottom + 10);
    this.bar.style.bottom = `${up}px`;
    this.panel.lift = this.bar.offsetHeight + 4;
    this.panel.messagesIn(view);
  }

  private tickFor(ref: SectionRef): HTMLLabelElement {
    let label = this.ticks.get(ref.id);
    if (!label) {
      label = document.createElement("label");
      label.className = "tick";
      const input = document.createElement("input");
      input.type = "checkbox";
      const about = ref.parts.map((p) => p.textContent ?? "").join(" ").replace(/\s+/g, " ").trim().slice(0, 60);
      input.setAttribute("aria-label", `${ref.kind === "prompt" ? "Your question" : "Answer"}: ${about || "a picture"}`);
      const { id } = ref;
      input.addEventListener("click", (e) => this.set(id, input.checked, e.shiftKey));
      label.append(input);
      // Shift-click would otherwise mark text on the page.
      label.addEventListener("mousedown", (e) => e.shiftKey && e.preventDefault());
      this.ticks.set(id, label);
      const at = this.refs.findIndex((r) => r.id === id);
      const next = this.refs.slice(at + 1).map((r) => this.ticks.get(r.id)).find((el) => el?.isConnected);
      this.layer.insertBefore(label, next ?? null);
    }
    const input = label.querySelector("input")!;
    input.checked = this.selection.has(ref.id);
    input.disabled = !this.selection.canTick(ref.id) || ref.writing;
    label.title = input.disabled ? "Wait for this answer to finish" : this.last ? "Hold Shift and click to tick everything in between" : "";
    return label;
  }

  private set(id: string, on: boolean, range: boolean, withQuestion = this.withQuestion) {
    this.selection.tick(id, on, { from: range ? this.last : undefined, withQuestion });
    this.last = id;
    this.result = "";
    this.place();
    this.draw();
  }

  private draw() {
    const n = this.selection.size;
    const strong = this.bar.querySelector(".count strong")!;
    const text = this.bar.querySelector(".count span")!;
    strong.textContent = n ? `${plural(n, "message")} ticked` : "Tick what you want to save";
    // Reading out every number would be noise. The end is announced.
    this.bar.querySelector(".count")!.setAttribute("aria-live", this.collecting ? "off" : "polite");
    if (this.collecting) {
      strong.textContent = "Collecting messages";
      text.textContent = this.countable ? `${n.toLocaleString("en")} of ${this.selection.known.toLocaleString("en")}` : `${n.toLocaleString("en")} so far`;
      text.classList.remove("alert");
      return;
    }
    const waiting = this.selection.waiting;
    text.textContent = this.filling ? "Loading long code. Esc stops it." : !waiting && this.result ? this.result : waiting ? "Some messages have not loaded yet. Scroll past them to add them."
      : n > 3 ? "Hold Shift and click to tick a whole stretch." : n ? "Ticks stay when you scroll." : "Press the box beside each message you want.";
    text.classList.toggle("alert", waiting && !this.filling);
    for (const name of ["preview", "save", "bind", "rich", "copy", "clear"]) this.button(name).setAttribute("aria-disabled", String(!n));
  }

  private showMenu(open: boolean) {
    this.menu.hidden = !open;
    this.button("more").setAttribute("aria-expanded", String(open));
  }

  private act(button: HTMLElement | null, byKey: boolean) {
    const name = button?.dataset.do;
    if (!name || button!.getAttribute("aria-disabled") === "true") return;
    if (name === "more") {
      this.showMenu(!!this.menu.hidden);
      if (!this.menu.hidden) this.menu.querySelector<HTMLElement>("[data-do]:not([aria-disabled='true']), input")!.focus();
      return;
    }
    this.showMenu(false);
    if (name === "stop") this.stop(undefined, byKey);
    if (name === "all") void this.collectAll();
    if (name === "halt") this.collecting?.abort();
    if (name === "clear") {
      this.result = "";
      this.selection.clear();
      this.place();
      this.draw();
      this.button("more").focus();
    }
    if (name === "rich" || name === "copy") void this.copy(name === "rich");
    if (name === "bind") void this.panel.busy(button!, "", () => this.finish("bind"));
    if (name === "preview" || name === "save") void this.panel.busy(this.button(name), "Preparing…", () => this.finish(name));
  }

  private document(): ExportDoc {
    return {
      title: this.site.title(), sourceName: this.site.name, sourceUrl: location.origin + location.pathname,
      exportedAt: new Date(), sections: this.selection.sections(), assets: [], linked: {},
    };
  }

  /** Loads the rest of the ticked code that is on the page. Returns false when the person stopped it. */
  private async fillTicked(): Promise<boolean> {
    this.look(true);
    const ids = this.refs.map((r) => r.id).filter((id) => id && this.selection.has(id) && this.selection.cut(id));
    if (!ids.length || this.filling) return true;
    const { signal } = (this.filling = new AbortController());
    this.layer.inert = true;
    this.draw();
    try {
      await this.fill(ids, signal);
      return !signal.aborted;
    } catch (error) {
      if (signal.aborted) return false;
      throw error;
    } finally {
      this.filling = undefined;
      this.layer.inert = false;
      this.draw();
    }
  }

  private async finish(kind: "preview" | "save" | "bind", accept = false, again = false): Promise<void> {
    try {
      if (!accept && !(await this.fillTicked())) return;
      this.look(true, again);
      const doc = this.document();
      const { assets, linked, failed } = await this.selection.pictures();
      const missing = [
        this.selection.waiting ? "some messages did not load" : "",
        failed.length ? `${plural(failed.length, "picture")} could not be copied` : "",
        this.selection.incompleteCode ? "part of a long code block is not loaded" : "",
      ].filter(Boolean);
      if (missing.length && !accept) {
        const what = join(missing);
        const one = this.selection.firstLacking(failed);
        const words = one && (new DOMParser().parseFromString(one.html, "text/html").body.textContent ?? "").replace(/\s+/g, " ").trim();
        const where = words ? `Scroll to the ${one.kind === "prompt" ? "question" : "answer"} that starts “${words.length > 48 ? `${words.slice(0, 48).trim()}…` : words}” and let it load` : "Scroll past the messages that did not load";
        return this.panel.problem("Some parts are missing", `${what[0]!.toUpperCase()}${what.slice(1)}. ${where}, then try again. Or go on without.`, [
          { label: "Try again", run: () => void this.finish(kind, false, true) },
          { label: `${{ preview: "Preview", save: "Save", bind: "Add" }[kind]} anyway`, run: () => void this.finish(kind, true) },
          { label: "Cancel", run: () => this.button(kind === "bind" ? "more" : kind).focus() },
        ]);
      }
      Object.assign(doc, { assets, linked });
      if (kind === "preview") return await this.openPreview(doc);
      if (kind === "bind") return await addToBinder(this.panel, doc);
      const file = markdownFile(doc);
      download(file);
      this.selection.clear();
      this.stop();
      const online = Object.keys(linked).length;
      this.panel.note(`Saved ${file.name}`, [
        `${plural(doc.sections.length, "message")}${assets.length ? ` and ${plural(assets.length, "picture")}` : ""}.`,
        "Find it in your downloads.",
        online ? `${plural(online, "picture")} could not be copied, so the file links to ${online === 1 ? "it" : "them"} online.` : "",
      ].filter(Boolean).join(" "));
    } catch (error) {
      console.error("ChatLeaf:", error);
      this.panel.problem({ preview: "The preview could not open", save: "The messages could not be saved", bind: "The messages could not be added" }[kind], "Your ticks are still here. If ChatLeaf was just updated, reload the page and choose again.", [{ label: "Close", run: () => this.button(kind === "bind" ? "more" : kind).focus() }]);
    }
  }

  private async copy(formatted: boolean) {
    const count = this.selection.pictureCount;
    try {
      if (!(await this.fillTicked())) return;
      const messages = plural(this.selection.size, "message");
      const notes = [
        this.selection.waiting ? "Messages that were not loaded are left out." : "",
        this.selection.incompleteCode ? "Some lines of code are missing. The text marks where." : "",
      ];
      const doc = this.document();
      if (formatted) {
        const { assets, linked } = await this.selection.pictures();
        const copy = await richText({ ...doc, assets, linked });
        await copyAndTell(this.panel, copy, `Copied ${messages} with formatting`, [...notes, ...losses(copy)]);
      } else {
        await copyAndTell(this.panel, { text: toMarkdown(doc, () => undefined) }, `Copied ${messages} as Markdown`, [...notes, count ? `${plural(count, "picture")} left out. Save Markdown keeps pictures.` : ""]);
      }
    } catch (error) {
      console.error("ChatLeaf:", error);
      this.panel.problem("The text could not be copied", "Click the page once, then try again.", [{ label: "Try again", run: () => void this.copy(formatted) }, { label: "Close", run() {} }]);
    }
    this.button("more").focus();
  }
}

/** Changes when a message does, for example when its pictures arrive. */
function markOf(ref: SectionRef): string {
  return ref.parts.map((p) => {
    const pictures = [...(p.matches("img") ? [p] : []), ...p.querySelectorAll("img")].map((i) => (i as HTMLImageElement).currentSrc || (i as HTMLImageElement).src);
    // Long code keeps its length while other lines of it are shown, so the text itself counts.
    let sum = 0;
    const text = p.textContent ?? "";
    for (let i = 0; i < text.length; i++) sum = (sum * 31 + text.charCodeAt(i)) | 0;
    return `${text.length}.${sum}|${pictures.map((src) => src.slice(0, 200)).join()}`;
  }).join("/");
}
