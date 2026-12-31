import { drawing } from "../adapters/drawing";
import { picturesInButton } from "../adapters/shared";
import { clean, safeUrl, type Rule } from "../core/cleaner";
import type { ExportDoc, PictureRef } from "../core/export-doc";
import { equationOf } from "./equations";
import { partsAround, shows } from "./find-part";

const MENUS = "nav, [role=navigation], [role=search], [role=menu], [role=tooltip], chatleaf-ui";
const words = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const meta = (name: string) => document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute("content")?.replace(/\s+/g, " ").trim();
const sizeOf = (el: Element) => el.getBoundingClientRect();

/** Turns a part of any page into a document. `found` is true when ChatLeaf chose the part, and may leave out what lies around the article. */
export function readPart(root: Element, found: boolean): { doc: ExportDoc; pictures: PictureRef[]; empty: boolean } {
  const { html, pictures } = clean([root], { idPrefix: "page", rule: rules(root, found) });
  const title = titleOf(root);
  const page = new DOMParser().parseFromString(html, "text/html");
  // The title is above the document already.
  const first = page.querySelector("h1");
  if (first && words(first) === title) first.remove();
  const text = page.body.innerHTML.trim();
  return {
    doc: {
      title, sourceName: meta("og:site_name") || location.hostname.replace(/^www\./, "") || "this page", sourceUrl: address(),
      exportedAt: new Date(), sections: [{ id: "page", kind: "content", html: text }], assets: [], linked: {},
    },
    pictures, empty: !words(page.body) && !pictures.length,
  };
}

function titleOf(root: Element): string {
  const shown = (within: ParentNode) => [...within.querySelectorAll("h1")].filter((h) => shows(h) && words(h));
  const inside = shown(root), all = shown(document);
  const h1 = inside[0] ?? (all.length === 1 ? all[0] : undefined);
  return (words(h1) || meta("og:title") || document.title.trim() || location.hostname || "Page").slice(0, 200);
}

/** The address, without the parts that only count visitors. */
function address(): string {
  const url = new URL(location.href);
  url.hash = "";
  url.search = url.search.slice(1).split("&").filter((pair) => !/^(utm_\w+|fbclid|gclid|msclkid|mc_[ce]id|igshid)(=|$)/.test(pair)).join("&");
  return url.href;
}

function rules(root: Element, found: boolean): Rule {
  const around = found ? partsAround(root) : new Set<Element>();
  return (el, tools) => {
    const { doc, children, picture, blocks } = tools;
    const make = (tag: string, nodes: Node[]) => {
      const out = doc.createElement(tag);
      out.append(...nodes);
      return out;
    };
    const tag = el.tagName.toUpperCase();
    // Some websites keep an equation hidden beside a picture of it.
    const math = el.querySelector(":scope > * > math annotation[encoding='application/x-tex']")?.closest("math");
    if (math && el.querySelector(":scope > img")) return children({ childNodes: [math] } as unknown as Node);
    if (tag === "BR") return undefined;
    const equation = equationOf(el);
    if (equation) {
      const span = doc.createElement("span");
      span.setAttribute("data-tex", equation.tex);
      span.textContent = equation.tex; // keeps the element from counting as empty
      if (equation.display) span.setAttribute("data-display", "");
      return [span];
    }
    if (tag === "MATH") return undefined;
    // An older way to draw equations. Their source, which comes with it, is used instead.
    if (tag !== "MJX-CONTAINER" && el.matches(".MathJax, .MathJax_Display, .MathJax_Preview") && document.querySelector("script[type^='math/tex']")) return [];
    if (el !== root) {
      if (el.matches(MENUS) || around.has(el) || !shows(el)) return [];
      if (onlyForScreenReaders(el)) return [];
    }
    if (el.shadowRoot) return children(el.shadowRoot);
    if (tag === "SLOT") {
      const given = (el as HTMLSlotElement).assignedNodes({ flatten: true });
      return given.length ? children({ childNodes: given } as unknown as Node) : undefined;
    }

    if (tag === "BUTTON") return el.closest("h1, h2, h3, h4, h5, h6, dt, summary") ? children(el) : picturesInButton(el, tools);
    if (tag === "IMG") return image(el as HTMLImageElement, root, tools);
    if (tag === "SVG") return sizeOf(el).width >= 100 && sizeOf(el).height >= 60 ? picture(drawing(el as unknown as SVGSVGElement), el.getAttribute("aria-label") ?? words(el.querySelector("title"))) : [];
    if (tag === "CANVAS") {
      if (sizeOf(el).width < 100 || sizeOf(el).height < 60) return [];
      try {
        return picture((el as HTMLCanvasElement).toDataURL("image/png"), el.getAttribute("aria-label") ?? "Drawing");
      } catch {
        return picture("", el.getAttribute("aria-label") ?? "Drawing"); // the page does not let anyone read it
      }
    }
    if (tag === "VIDEO" || tag === "IFRAME" || tag === "AUDIO") {
      if (sizeOf(el).width < 160 || sizeOf(el).height < 30) return [];
      const name = el.getAttribute("title") || el.getAttribute("aria-label") || (tag === "IFRAME" ? "a part from another website" : tag === "VIDEO" ? "a video" : "a recording");
      const href = tag === "IFRAME" ? safeUrl(el.getAttribute("src"), el.baseURI) : undefined;
      const what = href ? make("a", [doc.createTextNode(name)]) : doc.createTextNode(name);
      if (href) (what as Element).setAttribute("href", href);
      return [make("p", [make("em", [doc.createTextNode("Not included: "), what])])];
    }
    if (tag === "PRE") return [code(el, doc)];
    if (tag === "DT") return [make("p", [make("strong", children(el))])];
    if (tag === "TABLE" && (/^(presentation|none)$/.test(el.getAttribute("role") ?? "") || el.querySelector("table") || (el as HTMLTableElement).rows.length === 1 && (el as HTMLTableElement).rows[0]!.cells.length === 1)) {
      // A table that only puts things in place, not one with facts.
      return [...(el as HTMLTableElement).rows].flatMap((row) => [...row.cells].flatMap((cell) => blocks(children(cell))));
    }
    // The small sign that links to a heading.
    if (tag === "A" && /^#/.test(el.getAttribute("href") ?? "") && /^[#¶§🔗\s]*$/u.test(words(el)) && !el.querySelector("img")) return [];
    if (tag === "SPAN" && el.parentElement && !el.closest("h1, h2, h3, h4, h5, h6, th")) {
      const [own, around] = [getComputedStyle(el), getComputedStyle(el.parentElement)];
      let inside: Node[] | undefined;
      const wrap = (name: string) => (inside = (inside ?? children(el)).some((n) => n.textContent?.trim()) ? [make(name, inside ?? children(el))] : inside ?? children(el));
      if (Number(own.fontWeight) >= 600 && Number(around.fontWeight) < 600) wrap("strong");
      if (own.fontStyle === "italic" && around.fontStyle !== "italic") wrap("em");
      return inside;
    }
    return undefined;
  };
}

function onlyForScreenReaders(el: Element): boolean {
  const { width, height } = sizeOf(el);
  return width <= 1.5 && height <= 1.5 && getComputedStyle(el).position === "absolute" && !!words(el) && !el.querySelector("math");
}

function image(img: HTMLImageElement, root: Element, { doc, picture }: Parameters<Rule>[1]): Node[] {
  const shown = img.currentSrc || img.src;
  // Some websites fetch a picture only when you scroll to it, and keep its address here until then.
  const later = ["data-src", "data-original", "data-lazy-src"].map((name) => img.getAttribute(name)).find(Boolean) ?? null;
  const waiting = !shown || /^data:/.test(shown) && shown.length < 3000 || img.complete && img.naturalWidth <= 2;
  const src = (waiting && later ? safeUrl(later, img.baseURI) : undefined) ?? shown;
  const width = sizeOf(img).width || Number(img.getAttribute("width")) || img.naturalWidth;
  const height = sizeOf(img).height || Number(img.getAttribute("height")) || img.naturalHeight;
  if (img !== root && width && width < 48 && height < 48) return /^\p{Extended_Pictographic}/u.test(img.alt) ? [doc.createTextNode(img.alt)] : []; // an icon, or a drawn emoji
  if (!src && !img.alt.trim()) return [];
  return picture(/^(blob:|data:image\/|https?:|file:)/.test(src) ? src : "", img.alt);
}

function code(pre: Element, doc: Document): Node {
  const source = pre.querySelector("code") ?? pre;
  const plain = source.textContent ?? "";
  // Some websites show every line in a box of its own, without line breaks in the text.
  const drawn = plain.trim().includes("\n") ? plain : (source as HTMLElement).innerText ?? plain;
  const out = doc.createElement("code");
  out.textContent = drawn.replace(/\r\n?/g, "\n").replace(/^\n/, "").replace(/\s+$/, "");
  for (const el of [source, pre, pre.parentElement, pre.parentElement?.parentElement]) {
    const name = el?.getAttribute("data-language") ?? el?.getAttribute("data-lang") ?? /(?:^|\s)(?:language-|lang-|highlight-source-|brush:\s*)([\w+#.-]+)/.exec(el?.getAttribute("class") ?? "")?.[1];
    if (!name) continue;
    if (/^[\w+#.-]+$/.test(name) && !/^(text|plaintext|plain|none)$/i.test(name)) out.setAttribute("data-language", name.toLowerCase());
    break;
  }
  const box = doc.createElement("pre");
  box.append(out);
  return box;
}
