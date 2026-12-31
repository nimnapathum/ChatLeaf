import hljs from "highlight.js/lib/common";
import katex from "katex";
import type { Section } from "../core/export-doc";

/** Where a picture is, or undefined when it could not be saved. */
export type PictureSource = (id: string) => string | undefined;

/** Turns the clean sections into blocks for the page: equations drawn, code coloured, pictures in place. */
export function render(sections: Section[], picture: PictureSource): HTMLElement[] {
  return sections.flatMap((section, i) => {
    const { body } = new DOMParser().parseFromString(section.html, "text/html");
    const root = document.importNode(body, true);
    root.querySelectorAll<HTMLElement>("[data-tex]").forEach(equation);
    root.querySelectorAll<HTMLElement>("pre code").forEach(colour);
    root.querySelectorAll<HTMLImageElement>("img").forEach((img) => place(img, picture(img.getAttribute("data-asset") ?? "")));
    root.querySelectorAll("table").forEach(alignNumbers);
    root.querySelectorAll("li").forEach(tidyItem);
    root.querySelectorAll("a").forEach((a) => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
    const blocks = [...root.children] as HTMLElement[];
    if (section.kind !== "prompt") {
      // Two answers in a row, without the questions, need something between them.
      return i && sections[i - 1]!.kind !== "prompt" ? [document.createElement("hr"), ...blocks] : blocks;
    }
    const question = document.createElement("section");
    question.className = "question";
    question.append(...blocks);
    markShort(question);
    return [question];
  });
}

/** A short question can be a heading in a report. */
export function markShort(question: HTMLElement) {
  const text = [...question.children].filter((b) => b.textContent?.trim());
  question.classList.toggle("short", text.length === 1 && text[0]!.textContent!.trim().length <= 120 && !text[0]!.querySelector("br"));
}

export type Style = "chat" | "report";

/**
 * Changes what CSS alone cannot. In a report, a short question becomes the heading of the part that answers it,
 * and its pictures follow the words.
 */
export function restyle(blocks: HTMLElement[], style: Style): HTMLElement[] {
  if (style === "chat") return blocks;
  for (const question of blocks.filter((b) => b.matches(".question"))) {
    question.append(...[...question.children].filter((el) => el.querySelector("img, .missing") && !words(el)));
    const text = [...question.children].find(words);
    if (!question.matches(".short") || !text) continue;
    text.classList.add("words");
    text.setAttribute("role", "heading");
    text.setAttribute("aria-level", "2");
  }
  return blocks;
}

/** What someone wrote, without the note that stands in for a lost picture. */
export function words(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll(".missing").forEach((m) => m.remove());
  return copy.textContent?.trim() ?? "";
}

function equation(el: HTMLElement) {
  const tex = el.getAttribute("data-tex")!;
  const display = el.hasAttribute("data-display") && !el.closest("td, th");
  const out = document.createElement(display ? "div" : "span");
  out.className = display ? "equation" : "inline-equation";
  out.setAttribute("role", "math");
  out.setAttribute("aria-label", tex);
  try {
    katex.render(tex, out, { displayMode: display, output: "html", throwOnError: true, strict: "ignore", trust: false });
  } catch {
    // Better the source than nothing.
    const code = document.createElement("code");
    code.textContent = tex;
    out.replaceChildren(code);
  }
  el.replaceWith(out);
}

export function colour(code: HTMLElement) {
  const language = code.getAttribute("data-language") ?? "";
  if (hljs.getLanguage(language)) code.innerHTML = hljs.highlight(code.textContent ?? "", { language, ignoreIllegals: true }).value;
}

export function place(img: HTMLImageElement, src: string | undefined) {
  if (src) {
    img.referrerPolicy = "no-referrer";
    img.src = src;
  } else markMissing(img);
}

export function markMissing(img: HTMLImageElement) {
  const note = document.createElement("span");
  note.className = "missing";
  note.textContent = `Picture not included${img.alt ? `: ${img.alt}` : ""}`;
  if (img.dataset.asset) Object.assign(note.dataset, { asset: img.dataset.asset, alt: img.alt });
  img.replaceWith(note);
}

/** Numbers line up on the right, as in a printed table. */
function alignNumbers(table: HTMLTableElement) {
  const rows = [...table.rows];
  const body = rows.filter((r) => [...r.cells].some((c) => c.tagName === "TD"));
  const columns = Math.max(...rows.map((r) => r.cells.length));
  for (let i = 0; i < columns; i++) {
    const texts = body.map((r) => r.cells[i]?.textContent?.trim() ?? "").filter(Boolean);
    if (texts.length && texts.every((t) => /^[-+−$€£]?\d[\d.,\s]*(%|[a-zA-Z°²³/]{1,5})?$/.test(t))) rows.forEach((r) => r.cells[i]?.classList.add("number"));
  }
}

/** Puts loose text in a list item into a line of its own, so that every part is a block. */
function tidyItem(li: HTMLLIElement) {
  let line: HTMLElement | undefined;
  for (const node of [...li.childNodes]) {
    if (node instanceof HTMLElement && /^(P|UL|OL|PRE|TABLE|BLOCKQUOTE|H[1-6]|HR|DIV)$/.test(node.tagName)) line = undefined;
    else {
      if (!line) {
        line = document.createElement("div");
        line.className = "line";
        node.before(line);
      }
      line.append(node);
    }
  }
  li.querySelectorAll(":scope > .line").forEach((el) => !el.textContent?.trim() && !el.querySelector("img") && el.remove());
}
