import type { Panel } from "../panel/panel";
import { plural } from "../panel/shared";
import { beside, blockOf, larger, smaller } from "./find-part";

/** Lets someone point at a part of the page and click it, or walk there with the arrow keys. */
export class Picker {
  private glass: HTMLElement;
  private marks: HTMLElement;
  private bar: HTMLElement;
  private part?: Element;
  /** Where larger parts were entered from, so that Down goes back the same way. */
  private inner: Element[] = [];
  private pointer?: { x: number; y: number };
  private done?: (part?: Element) => void;

  constructor(private panel: Panel) {
    const add = (tag: string, name: string) => {
      const el = panel.root.appendChild(document.createElement(tag));
      el.className = name;
      el.hidden = true;
      return el;
    };
    // Lies over the page, so that a click cannot press anything there.
    this.glass = add("div", "glass");
    this.marks = add("div", "stage chosen picking");
    this.marks.innerHTML = '<div class="marks"></div>';
    this.bar = add("section", "bar");
    this.bar.setAttribute("aria-label", "Choose a part of the page");
    this.bar.tabIndex = -1;
    this.bar.innerHTML = '<div class="count"><strong>Click the part you want</strong><span>Or use the arrow keys, then Enter. Esc cancels.</span></div><span class="size" role="status"></span><button type="button" class="second">Cancel</button>';

    this.glass.addEventListener("pointermove", (e) => {
      if (this.pointer?.x === e.clientX && this.pointer.y === e.clientY) return; // the page moved, not the mouse
      this.pointer = { x: e.clientX, y: e.clientY };
      this.follow();
    });
    this.glass.addEventListener("click", (e) => {
      this.pointer = { x: e.clientX, y: e.clientY };
      this.follow();
      this.finish(this.part);
    });
    // The page may close a menu or count a visit when it notices a click.
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "auxclick", "contextmenu"]) this.glass.addEventListener(type, (e) => e.stopPropagation());
    this.glass.addEventListener("wheel", (e) => this.scroll(e), { passive: false });
    this.bar.querySelector("button")!.addEventListener("click", () => this.finish());
    document.addEventListener("scroll", () => this.done && requestAnimationFrame(() => (this.pointer ? this.follow() : this.draw())), { passive: true, capture: true });
    addEventListener("resize", () => this.done && this.draw());
    document.addEventListener("keydown", (e) => this.done && this.key(e), true);
  }

  get active() {
    return !!this.done;
  }

  /** The part someone chose, or undefined when they changed their mind. */
  pick(start?: Element): Promise<Element | undefined> {
    this.finish();
    this.glass.hidden = this.marks.hidden = this.bar.hidden = false;
    this.bar.style.left = "50%";
    this.bar.style.bottom = "24px";
    this.pointer = undefined;
    this.choose(start ?? document.body);
    this.bar.focus({ preventScroll: true });
    return new Promise((done) => (this.done = done));
  }

  private finish(part?: Element) {
    this.glass.hidden = this.marks.hidden = this.bar.hidden = true;
    const done = this.done;
    this.done = undefined;
    done?.(part);
  }

  private under({ x, y }: { x: number; y: number }) {
    return document.elementsFromPoint(x, y).find((el) => el !== this.panel.host);
  }

  private follow() {
    const el = this.pointer && this.under(this.pointer);
    if (!el) return;
    const part = blockOf(el === document.documentElement ? document.body : el);
    if (part !== this.part) this.choose(part);
    else this.draw();
  }

  private choose(part: Element, keep = false) {
    if (!keep) this.inner = [];
    this.part = part;
    const words = ((part instanceof HTMLElement ? part.innerText : part.textContent) ?? "").split(/\s+/).filter(Boolean).length;
    const pictures = part.querySelectorAll("img, svg, canvas").length + Number(part.matches("img, svg, canvas"));
    this.bar.querySelector(".size")!.textContent = words || !pictures ? plural(words, "word") : plural(pictures, "picture");
    this.draw();
  }

  private draw() {
    if (!this.part) return;
    this.panel.followTheme(this.part);
    const { left, top, width, height } = this.part.getBoundingClientRect();
    Object.assign(this.marks.style, { left: "0", top: "0", width: "100vw", height: "100vh" });
    Object.assign(this.marks.querySelector<HTMLElement>(".marks")!.style, { left: `${left - 6}px`, top: `${top - 6}px`, width: `${width + 12}px`, height: `${height + 12}px` });
  }

  private key(e: KeyboardEvent) {
    const onButton = e.composedPath()[0] instanceof HTMLButtonElement;
    if (e.key === "Tab" || ((e.key === "Enter" || e.key === " ") && onButton) || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") return this.finish();
    if (e.key === "Enter") return this.finish(this.part);
    const part = this.part!;
    let next: Element | undefined;
    if (e.key === "ArrowUp" && (next = larger(part))) this.inner.push(part);
    if (e.key === "ArrowDown") next = this.inner.pop() ?? smaller(part);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      next = beside(part, e.key === "ArrowRight" ? 1 : -1);
      this.inner = [];
    }
    if (!next) return;
    this.pointer = undefined;
    this.choose(next, true);
    const { top, bottom } = next.getBoundingClientRect();
    if (bottom < 80 || top > innerHeight - 140) next.scrollIntoView({ block: bottom - top > innerHeight * 0.7 ? "start" : "center" });
  }

  /** The glass takes the wheel, so it is passed on to whatever scrolls below it. */
  private scroll(e: WheelEvent) {
    if (e.ctrlKey) return;
    const step = e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? innerHeight : 1;
    for (let el = this.under({ x: e.clientX, y: e.clientY }); el && el !== document.body && el !== document.documentElement; el = el.parentElement ?? undefined) {
      if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
      const before = el.scrollTop;
      el.scrollTop += e.deltaY * step;
      if (el.scrollTop !== before) return e.preventDefault();
    }
  }
}
