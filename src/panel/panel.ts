import { ICONS } from "./icons";
import styles from "./panel.css?inline";

export type Choice = { label: string; run: () => void };
export type Box = { top: number; left: number; right: number; bottom: number };

/** What the card shows about the document it is about to save. */
export type Draft = {
  name: string;
  about: string;
  /** Cleaned HTML, already free of scripts. */
  html: string;
  /** undefined when there is no question to include. */
  question?: { included: boolean; missing: boolean };
  warning?: string;
  /** Good to know, but nothing is wrong. */
  hint?: string;
};

type Actions = { open: () => void; choose: () => void; preview: () => Promise<void>; save: () => Promise<void>; copy: () => Promise<void>; includeQuestion: (on: boolean) => void };

const MARGIN = 12;

/** Everything ChatLeaf draws on the page. It lives in one shadow root outside the page's own content. */
export class Panel {
  readonly host = document.createElement("chatleaf-ui");
  private find: <T extends HTMLElement>(selector: string) => T;
  readonly root: HTMLElement;
  /** Room taken by the bar, which messages stay above. */
  lift = 0;
  /** Lets the bar close with Esc. Returns true when it used the key. */
  onEscape: () => boolean = () => false;
  /** Where the keyboard goes after a message closes, while messages are being chosen. */
  home: () => HTMLElement | undefined = () => undefined;
  /** What had the keyboard before ChatLeaf took it, usually the page's message box. */
  private cameFrom?: HTMLElement;
  private open: HTMLButtonElement;
  private card: HTMLElement;
  private stage: HTMLElement;
  private message: HTMLElement;
  private timer = 0;

  constructor(actions: Actions) {
    const shadow = this.host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${styles}</style><div class="root">
      <div class="stage" hidden><div class="marks"></div></div>
      <button type="button" class="open" aria-haspopup="dialog" aria-expanded="false" title="Save this answer (${/Mac/.test(navigator.platform) ? "Option" : "Alt"}+Shift+S)" hidden>${ICONS.leaf}<span>Save</span></button>
      <section class="card" role="dialog" aria-labelledby="title" hidden>
        <header><h2 id="title">Save this answer</h2><button type="button" class="icon close" aria-label="Close" title="Close (Esc)">${ICONS.close}</button></header>
        <div class="tray" aria-hidden="true" inert><div class="sheet"><div class="doc"></div></div></div>
        <div class="body">
          <div><p class="name"></p><p class="about"></p></div>
          <label class="switch"><span>Include my question</span><input type="checkbox" role="switch"></label>
          <p class="warn" hidden>${ICONS.alert}<span></span></p>
          <div class="actions"><button type="button" class="primary preview" title="See the pages first, then save them"><span>Preview PDF</span></button><button type="button" class="second save" title="A text file for notes apps and editors"><span>Save Markdown</span></button><button type="button" class="second copy" aria-label="Copy as Markdown" title="Copy as Markdown, without pictures">${ICONS.copy}</button></div>
          <button type="button" class="choose">${ICONS.ticks}<span>Choose several messages</span></button>
          <p class="private">ChatLeaf reads this chat only to make your file, on this computer. It sends your chat to no one.</p>
        </div>
      </section>
      <div class="message" role="status" hidden></div></div>`;
    this.find = (s) => shadow.querySelector(s)!;
    this.root = this.find(".root");
    this.open = this.find(".open");
    this.card = this.find(".card");
    this.stage = this.find(".stage");
    this.message = this.find(".message");

    this.open.addEventListener("click", () => (this.cardIsOpen ? this.closeCard(true) : actions.open()));
    this.find(".close").addEventListener("click", () => this.closeCard(true));
    this.find("input").addEventListener("change", (e) => actions.includeQuestion((e.target as HTMLInputElement).checked));
    this.find(".save").addEventListener("click", () => this.busy(this.find(".save"), "Saving…", actions.save));
    this.find(".preview").addEventListener("click", () => this.busy(this.find(".preview"), "Preparing…", actions.preview));
    this.find(".copy").addEventListener("click", () => this.busy(this.find(".copy"), "", actions.copy));
    this.find(".choose").addEventListener("click", actions.choose);
    document.addEventListener("pointerdown", (e) => {
      if (!e.composedPath().includes(this.host)) this.closeCard();
    }, true);
    shadow.addEventListener("keydown", (e) => this.onKey(e as KeyboardEvent));
    shadow.addEventListener("focusin", (e) => {
      const from = (e as FocusEvent).relatedTarget;
      if (from instanceof HTMLElement && from.getRootNode() !== shadow) this.cameFrom = from;
    });
    // The page moves typing into its own message box; keep these keys here.
    for (const type of ["keyup", "keypress"]) shadow.addEventListener(type, (e) => e.stopPropagation());
    this.attach();
  }

  /** Puts the panel back if the page has removed it. */
  attach() {
    if (!this.host.isConnected) document.documentElement.append(this.host);
  }

  get cardIsOpen() {
    return !this.card.hidden;
  }

  get hasFocus() {
    return !!this.host.shadowRoot!.activeElement;
  }

  /** Places everything around an answer. `whole` also takes in the question when it is included. */
  showAt(answer: Box, whole: Box, view: Box, sample: Element) {
    this.attach();
    this.followTheme(sample);
    const room = view.right - answer.right;
    this.open.classList.toggle("small", room < 108);
    this.open.hidden = false;
    const width = this.open.offsetWidth;
    const outside = room >= width + MARGIN * 2;
    const left = outside ? answer.right + MARGIN : view.right - width - MARGIN;
    const start = outside ? answer.top : answer.top - 42;
    const top = Math.max(Math.min(Math.max(start, view.top + MARGIN), answer.bottom - 36, view.bottom - 48), view.top + MARGIN);
    place(this.open, left, top);

    if (!this.cardIsOpen) return;
    const { offsetWidth: w, offsetHeight: h } = this.card;
    const below = top + 36 + 8;
    const fits = below + h + MARGIN <= innerHeight;
    place(this.card, Math.max(MARGIN, Math.min(left + width - w, innerWidth - w - MARGIN)), fits ? below : Math.max(MARGIN, innerHeight - h - MARGIN));
    // When the card has to move up, it goes beside its button instead of over it.
    if (!fits && left - w - 8 >= MARGIN) this.card.style.left = `${left - w - 8}px`;

    place(this.stage, view.left, view.top);
    this.stage.style.width = `${view.right - view.left}px`;
    this.stage.style.height = `${Math.max(0, view.bottom - view.top)}px`;
    const marks = this.find(".marks");
    place(marks, whole.left - view.left - 14, whole.top - view.top - 14);
    marks.style.width = `${whole.right - whole.left + 28}px`;
    marks.style.height = `${whole.bottom - whole.top + 28}px`;
    this.stage.hidden = false;
  }

  hide() {
    this.closeCard();
    this.open.hidden = true;
  }

  focusSave() {
    this.open.focus({ preventScroll: true });
  }

  /** Gives the keyboard back to the page, at the place it was taken from. */
  leave() {
    const back = this.cameFrom;
    this.cameFrom = undefined;
    (this.host.shadowRoot!.activeElement as HTMLElement | null)?.blur();
    if (back?.isConnected) back.focus({ preventScroll: true });
  }

  private afterMessage() {
    if (this.hasFocus && !this.message.contains(this.host.shadowRoot!.activeElement)) return;
    const next = this.home() ?? (this.cardIsOpen ? this.find(".preview") : this.open.hidden ? undefined : this.open);
    if (next) next.focus({ preventScroll: true });
    else this.leave();
  }

  /** Opens the card, or updates it when it is open. */
  showCard(draft: Draft) {
    const fresh = !this.cardIsOpen;
    this.find(".doc").innerHTML = draft.html;
    this.find(".name").textContent = draft.name;
    this.find(".about").textContent = draft.about;
    this.find(".switch").hidden = !draft.question || draft.question.missing;
    this.find<HTMLInputElement>("input").checked = !!draft.question?.included;
    this.find(".warn").hidden = !draft.warning && !draft.hint;
    this.find(".warn").classList.toggle("calm", !draft.warning);
    this.find(".warn span").textContent = draft.warning ?? draft.hint ?? "";
    this.card.hidden = false;
    this.open.setAttribute("aria-expanded", "true");
    if (fresh) {
      this.message.hidden = true;
      this.card.scrollTop = 0;
      this.find(".preview").focus({ preventScroll: true });
    } else {
      // The crop marks slide to take the question in or leave it out.
      const marks = this.find(".marks");
      marks.classList.add("moving");
      setTimeout(() => marks.classList.remove("moving"), 200);
    }
  }

  closeCard(returnFocus = false) {
    if (this.card.hidden) return;
    this.card.hidden = true;
    this.stage.hidden = true;
    this.open.setAttribute("aria-expanded", "false");
    if (returnFocus) this.focusSave();
  }

  /** A short note that goes away by itself. `reach` moves the keyboard to its button, which would be gone before anyone could tab to it. */
  note(title: string, detail = "", action?: Choice, reach = false) {
    const text = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = title;
    text.append(strong, detail);
    this.show(false, ICONS.done, text);
    if (action) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = action.label;
      button.addEventListener("click", () => {
        this.message.hidden = true;
        action.run();
      });
      this.message.append(button);
      if (reach) button.focus({ preventScroll: true });
    }
    const end = () => {
      // Not while someone is reading it or about to press its button.
      if (this.message.matches(":hover") || this.message.contains(this.host.shadowRoot!.activeElement)) return void (this.timer = window.setTimeout(end, 1500));
      this.message.hidden = true;
      this.message.replaceChildren(); // an Undo button would keep its copies in memory
    };
    this.timer = window.setTimeout(end, detail || action ? 8000 : 5000);
  }

  /** Something needs a decision. Stays until the person chooses. The last choice is the one that changes nothing; Esc takes it. `quiet` is for news nobody asked for: it must not take the keyboard from someone who is typing. */
  problem(title: string, detail: string, choices: Choice[], quiet = false) {
    const text = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = title;
    const buttons = document.createElement("div");
    buttons.className = "choices";
    choices.forEach(({ label, run }, i) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = i === 0 ? "primary" : i === 1 && choices.length > 2 ? "second" : "";
      el.textContent = label;
      el.addEventListener("click", () => {
        run();
        // Unless the choice led to another message.
        if (this.message.contains(el)) {
          this.afterMessage();
          this.message.hidden = true;
        }
      });
      buttons.append(el);
    });
    text.append(strong, detail, buttons);
    this.show(true, ICONS.alert, text);
    this.message.setAttribute("aria-label", title);
    if (quiet) this.message.setAttribute("role", "alert");
    else buttons.querySelector("button")?.focus({ preventScroll: true });
  }

  /** Where messages go: above the page's message box, in the middle of the chat. */
  messagesIn(view: Box) {
    this.message.style.left = `${(view.left + view.right) / 2}px`;
    this.message.style.bottom = `${Math.max(24, innerHeight - view.bottom + 16) + this.lift}px`;
  }

  private show(problem: boolean, icon: string, content: HTMLElement) {
    this.attach();
    clearTimeout(this.timer);
    this.message.className = problem ? "message problem" : "message";
    this.message.setAttribute("role", problem ? "alertdialog" : "status");
    this.message.removeAttribute("aria-label");
    this.message.innerHTML = icon;
    this.message.append(content);
    this.message.hidden = false;
  }

  async busy(button: HTMLElement, label: string, run: () => Promise<void>) {
    if (button.getAttribute("aria-disabled") === "true") return;
    const span = button.querySelector("span");
    const before = span?.textContent ?? "";
    button.setAttribute("aria-disabled", "true");
    // Quick work should not flicker.
    const timer = setTimeout(() => span && (span.textContent = label), 150);
    await run().finally(() => {
      clearTimeout(timer);
      if (span) span.textContent = before;
      button.removeAttribute("aria-disabled");
    });
  }

  private onKey(e: KeyboardEvent) {
    // The page has its own shortcuts and moves typing into its message box.
    e.stopPropagation();
    const active = this.host.shadowRoot!.activeElement;
    const inMessage = !this.message.hidden && this.message.contains(active);
    if (e.key === "Escape") {
      if (inMessage) {
        const choices = this.message.querySelectorAll<HTMLElement>(".choices button");
        if (choices.length) return choices[choices.length - 1]!.click();
        this.afterMessage();
        this.message.hidden = true;
      }
      else if (this.cardIsOpen) this.closeCard(true);
      else if (this.onEscape()) return;
      else this.leave();
    }
    const inside = inMessage && this.message.matches(".problem") ? this.message : this.cardIsOpen ? this.card : undefined;
    if (e.key === "Tab" && inside) {
      const stops = [...inside.querySelectorAll<HTMLElement>("button, input")].filter((el) => el.offsetParent);
      const edge = e.shiftKey ? stops[0] : stops.at(-1);
      if (active !== edge) return;
      e.preventDefault();
      (e.shiftKey ? stops.at(-1) : stops[0])!.focus();
    }
  }

  /** Light text on the page means the page is dark. */
  followTheme(sample: Element) {
    const [r = 0, g = 0, b = 0] = (getComputedStyle(sample).color.match(/[\d.]+/g) ?? []).map(Number);
    this.root.classList.toggle("dark", (r + g + b) / 3 > 140);
  }
}

function place(el: HTMLElement, left: number, top: number) {
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}
