import type { PictureRef } from "./export-doc";

export type Tools = {
  doc: Document;
  children: (el: Node) => Node[];
  /** Adds a picture. One without a usable address is reported as missing, never skipped in silence. */
  picture: (src: string, alt: string) => Node[];
  /** Puts loose text between blocks into paragraphs. */
  blocks: (nodes: Node[]) => Node[];
};

/**
 * Site-specific handling for one element. Return nodes to use them instead,
 * an empty array to drop the element, or undefined for the normal handling.
 */
export type Rule = (el: Element, tools: Tools) => Node[] | undefined;

const DROP = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "BUTTON", "LABEL", "LEGEND", "INPUT", "SELECT", "TEXTAREA", "SVG", "IFRAME", "OBJECT", "EMBED", "CANVAS", "VIDEO", "AUDIO", "LINK", "META"]);
const BLOCK = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "PRE", "BLOCKQUOTE", "TABLE", "HR"]);
const INLINE: Record<string, string> = { STRONG: "strong", B: "strong", EM: "em", I: "em", DEL: "del", S: "del", SUB: "sub", SUP: "sup" };
const WRAPPER = new Set(["DIV", "SECTION", "ARTICLE", "MAIN", "FIGURE", "FIGCAPTION", "FIELDSET", "HEADER", "FOOTER", "ASIDE", "DETAILS", "SUMMARY", "DL", "DT", "DD"]);

export function safeUrl(value: string | null, base: string): string | undefined {
  try {
    const url = new URL(value ?? "", base);
    return value && ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Builds new HTML from the allowed tags only. Nothing is copied across as it is,
 * so scripts, event handlers and styles cannot get through.
 * Reads the live element, because some pages show bold text only through CSS.
 */
export function clean(roots: Element[], options: { rule?: Rule; idPrefix: string }): { html: string; pictures: PictureRef[] } {
  const doc = document.implementation.createHTMLDocument("");
  const pictures: PictureRef[] = [];

  const make = (tag: string, children: Node[] = []) => {
    const el = doc.createElement(tag);
    el.append(...children);
    return el;
  };
  const isBlock = (n: Node) => n instanceof Element && (BLOCK.has(n.tagName) || n.hasAttribute("data-display"));
  const isEmpty = (nodes: Node[]) => nodes.every((n) => !n.textContent?.trim() && !hasContent(n));
  const hasContent = (n: Node) => n instanceof Element && (n.matches("[data-tex], img, hr") || !!n.querySelector("[data-tex], img"));

  const children = (el: Node): Node[] => [...el.childNodes].flatMap(walk);

  /** Puts loose text between blocks into paragraphs. */
  const blocks = (nodes: Node[]): Node[] => {
    const out: Node[] = [];
    let loose: Node[] = [];
    const flush = () => {
      if (!isEmpty(loose)) out.push(make("p", loose));
      loose = [];
    };
    for (const n of nodes) {
      if (isBlock(n)) {
        flush();
        out.push(n);
      } else if (n.nodeName === "IMG") {
        // A picture stands alone, so a caption after it starts a new line.
        flush();
        out.push(make("p", [n]));
      } else loose.push(n);
    }
    flush();
    return out;
  };

  /** Takes blocks apart where only a line of text is allowed. */
  const inline = (nodes: Node[], join: () => Node): Node[] => {
    const out: Node[] = [];
    let afterBlock = false;
    for (const n of nodes) {
      const block = n instanceof Element && (BLOCK.has(n.tagName) || n.tagName === "LI");
      const parts = block && n.nodeName !== "PRE" ? inline([...n.childNodes], join) : [n];
      if (isEmpty(parts) && block) continue;
      if ((block || afterBlock) && !isEmpty(out)) out.push(join());
      if (n.nodeName === "LI") out.push(doc.createTextNode("• "));
      out.push(...parts);
      afterBlock = block;
    }
    return out;
  };
  const space = () => doc.createTextNode(" ");

  function walk(node: Node): Node[] {
    if (node.nodeType === Node.TEXT_NODE) return text(node);
    if (!(node instanceof Element)) return [];
    const tag = node.tagName.toUpperCase();
    const special = options.rule?.(node, { doc, children, picture: addPicture, blocks });
    if (special) return special;
    if (DROP.has(tag) || node.hasAttribute("hidden") || node.getAttribute("aria-hidden") === "true") return [];

    if (tag === "MATH") return equation(node);
    if (tag === "BR") return [make("br")];
    if (tag === "HR") return [make("hr")];
    if (tag === "IMG") return picture(node as HTMLImageElement);
    if (tag === "PRE") return [codeBlock(node)];
    if (tag === "CODE") {
      const code = make("code");
      code.textContent = node.textContent;
      return code.textContent ? [code] : [];
    }
    if (tag === "TABLE") return table(node as HTMLTableElement);
    if (tag === "UL" || tag === "OL") return list(node);
    if (tag === "A") return link(node);
    if (tag === "BLOCKQUOTE") {
      const inside = blocks(children(node));
      return inside.length ? [make("blockquote", inside)] : [];
    }
    if (/^(P|H[1-6])$/.test(tag)) {
      const inside = children(node);
      // Some pages put blocks, such as display equations, inside a paragraph.
      if (tag === "P" && inside.some(isBlock)) return blocks(inside);
      const line = inline(inside, space);
      return isEmpty(line) ? [] : [make(tag, line)];
    }
    if (INLINE[tag]) {
      const inside = children(node);
      return isEmpty(inside) ? inside : [make(INLINE[tag], inside)];
    }
    if (WRAPPER.has(tag)) return blocks(children(node));
    return children(node);
  }

  /** Where the page shows line breaks in the text, they are kept. */
  function text(node: Node): Node[] {
    const value = node.textContent ?? "";
    if (!value.trim().includes("\n") || !/^(pre|break)/.test(getComputedStyle(node.parentElement!).whiteSpace)) return [doc.createTextNode(value)];
    return value.split("\n").flatMap((line, i) => (i ? [make("br"), doc.createTextNode(line)] : [doc.createTextNode(line)]));
  }

  function equation(node: Element): Node[] {
    const tex = node.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
    if (!tex) return [doc.createTextNode(node.textContent ?? "")];
    const span = make("span");
    span.setAttribute("data-tex", tex);
    span.textContent = tex; // keeps the element from counting as empty
    if (node.getAttribute("display") === "block") span.setAttribute("data-display", "");
    return [span];
  }

  function picture(node: HTMLImageElement): Node[] {
    const src = node.currentSrc || node.src;
    return /^(blob:|data:image\/|https?:)/.test(src) ? addPicture(src, node.alt)
      : node.alt.trim() ? addPicture("", node.alt) : []; // not loaded yet: say so later, do not skip it
  }

  function addPicture(src: string, alt: string): Node[] {
    const id = `${options.idPrefix}-${pictures.length + 1}`;
    pictures.push({ id, src, alt: alt.trim() });
    const img = make("img");
    img.setAttribute("data-asset", id);
    img.setAttribute("alt", alt.trim());
    return [img];
  }

  function codeBlock(node: Element): Node {
    const source = node.querySelector("code") ?? node;
    const language = source.getAttribute("data-code-language") ?? /(?:^|\s)language-([\w+#.-]+)/.exec(source.className)?.[1] ?? "";
    const code = make("code");
    code.textContent = (source.textContent ?? "").replace(/^\n/, "").replace(/\s+$/, "");
    if (/^[\w+#.-]+$/.test(language) && !["text", "plaintext"].includes(language)) code.setAttribute("data-language", language);
    return make("pre", [code]);
  }

  function link(node: Element): Node[] {
    const inside = inline(children(node), space);
    const href = safeUrl(node.getAttribute("href"), node.baseURI);
    if (!href || isEmpty(inside)) return inside;
    const a = make("a", inside);
    a.setAttribute("href", href);
    return [a];
  }

  function list(node: Element): Node[] {
    const items = [...node.children].filter((c) => c.tagName === "LI").flatMap((li) => {
      const inside = blocks(children(li));
      if (!inside.length) return [];
      // "Text" or "text, then a deeper list" stays compact.
      const [first, ...rest] = inside;
      const compact = first instanceof Element && first.tagName === "P" && rest.every((n) => /^(UL|OL)$/.test(n.nodeName));
      return [make("li", compact ? [...first.childNodes, ...rest] : inside)];
    });
    if (!items.length) return [];
    const out = make(node.tagName, items);
    const start = Number(node.getAttribute("start"));
    if (node.tagName === "OL" && Number.isInteger(start) && start > 1) out.setAttribute("start", String(start));
    return [out];
  }

  function table(node: HTMLTableElement): Node[] {
    // A cell that covers several places is followed by empty ones, so that every column keeps its place.
    const covered: number[] = [];
    const rows = [...node.rows].map((row) => {
      const cells: Node[] = [];
      const fill = () => {
        for (; covered[cells.length]; ) covered[cells.length]!--, cells.push(make("td"));
      };
      for (const cell of row.cells) {
        fill();
        const at = cells.length, wide = Math.min(cell.colSpan, 50);
        cells.push(make(cell.tagName, inline(children(cell), () => make("br"))), ...Array.from({ length: wide - 1 }, () => make(cell.tagName)));
        for (let i = at; i < at + wide; i++) covered[i] = Math.min(cell.rowSpan || 1, node.rows.length) - 1;
      }
      fill();
      return make("tr", cells);
    });
    const caption = node.caption ? inline(children(node.caption), space) : [];
    return rows.length ? [...(isEmpty(caption) ? [] : [make("p", [make("strong", caption)])]), make("table", [make("tbody", rows)])] : [];
  }

  const body = make("div", blocks(roots.flatMap(walk)));
  return { html: body.innerHTML, pictures };
}
