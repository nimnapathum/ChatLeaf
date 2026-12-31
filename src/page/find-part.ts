/** Words that websites use for the parts around an article. They count only for small parts: a page can be called "has-sidebar" as a whole. */
const AROUND = /(^|[\s_-])(comments?|disqus|related|recommend(ed|ations?)|newsletter|subscribe|promos?|advert(isement)?s?|ads?|sponsor(ed)?|share|sharing|social|cookies?|consent|breadcrumbs?|sidebar|toc|table-of-contents|pagination|paywall|editsection|catlinks|navbox|no-?print|d-print-none)([\s_-]|$)/i;
const NEVER = "script, style, noscript, template, nav, form[role=search], button, select, textarea, [role=navigation], [role=search], [role=dialog], [role=menu], [role=banner], [role=contentinfo], [role=complementary], [aria-modal=true], chatleaf-ui";

/** What the page really shows. Closed details count: someone can open them. So does a wrapper without a box of its own. */
export const shows = (el: Element) => el.checkVisibility({ visibilityProperty: true }) || !!el.closest("details:not([open])") || getComputedStyle(el).display === "contents";
const aroundWord = (el: Element) => AROUND.exec(`${el.id} ${el.getAttribute("class") ?? ""}`)?.[2]?.toLowerCase();
const lengthOf = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim().length;

/** The website's own header and footer, not those of an article. */
const isFrame = (el: Element) => /^(HEADER|FOOTER)$/.test(el.tagName) && !el.closest("article, main, [role=main]");

/** What lies around an article inside this part. Empty when no real article would remain: on a page of comments, they are the content. */
export function partsAround(root: Element): Set<Element> {
  const all = prose(root) || 1;
  const inside = [...root.querySelectorAll("*")];
  // When one long comment is most of the page, the short ones beside it are content as well.
  const main = new Set(inside.map((el) => aroundWord(el) && prose(el) >= all * 0.35 ? aroundWord(el) : undefined));
  const parts = inside.filter((el) => isFrame(el) || (aroundWord(el) && !main.has(aroundWord(el))) || (el.tagName === "ASIDE" && mostlyLinks(el)));
  const chosen = new Set(parts);
  const outer = parts.filter((el) => { for (let at = el.parentElement; at && at !== root; at = at.parentElement) if (chosen.has(at)) return false; return true; });
  const aside = outer.reduce((n, el) => n + prose(el), 0), rest = all - aside;
  return rest < 500 || rest < aside ? new Set(parts.filter(isFrame)) : chosen;
}

/** How much there is to read, in letters. Menus are links, and what does not show does not count. */
function prose(el: Element): number {
  if (el.matches("a, script, style, noscript, template, button") || !shows(el)) return 0;
  let n = 0;
  for (const node of el.childNodes) n += node instanceof Element ? prose(node) : node.nodeType === Node.TEXT_NODE ? lengthOf(node.textContent) : 0;
  return n;
}

/** True when most of the words are links, as in a menu. */
export function mostlyLinks(el: Element): boolean {
  const all = lengthOf(el.textContent);
  return all > 0 && [...el.querySelectorAll("a")].reduce((n, a) => n + lengthOf(a.textContent), 0) > all / 2;
}

/** The part of the page that holds most of its words, without menus, side columns and comments. */
export function findPart(): Element {
  const weights = new Map<Element, number>();
  const around = partsAround(document.body);
  const weigh = (el: Element, inLink: boolean): number => {
    if (el.matches(NEVER) || around.has(el) || !shows(el)) return 0;
    const link = inLink || el.tagName === "A";
    let weight = 0;
    for (const node of el.childNodes) {
      if (node instanceof Element) weight += weigh(node, link);
      else if (node.nodeType === Node.TEXT_NODE) weight += lengthOf(node.textContent) * (link ? 0.25 : 1);
    }
    weights.set(el, weight);
    return weight;
  };
  const total = weigh(document.body, false);
  let part: Element = document.body;
  for (;;) {
    const next = [...part.children].find((el) => (weights.get(el) ?? 0) >= total * 0.65);
    if (!next) break;
    part = next;
  }
  if (part !== document.body) part = blockOf(part);
  // The website's own frame around an article also holds the picture and the words above it.
  const frame = part.parentElement?.closest("article, main, [role=main]");
  return frame && (weights.get(frame) ?? 0) <= (weights.get(part) ?? 0) * 1.3 ? frame : part;
}

const boxOf = (el: Element) => el.getBoundingClientRect();
const hasSize = (el: Element) => boxOf(el).width >= 40 && boxOf(el).height >= 14;
const sameBox = (a: Element, b: Element) => {
  const [x, y] = [boxOf(a), boxOf(b)];
  return Math.abs(x.top - y.top) < 5 && Math.abs(x.left - y.left) < 5 && Math.abs(x.right - y.right) < 5 && Math.abs(x.bottom - y.bottom) < 5;
};

/** The paragraph, picture, table or other whole part that an element belongs to. */
export function blockOf(el: Element): Element {
  const whole = el.closest("pre, figure, math, .katex-display") ?? [...parentsOf(el)].findLast((p) => /^svg$/i.test(p.tagName)) ?? (el.closest("td, th") && el.closest("table")) ?? el;
  let block = whole;
  while (block.parentElement && block !== document.body && (/^(inline|contents)$/.test(getComputedStyle(block).display) && !/^(img|svg|canvas|video)$/i.test(block.tagName) || !hasSize(block))) block = block.parentElement;
  return block;
}

function* parentsOf(el: Element) {
  for (let at: Element | null = el; at; at = at.parentElement) yield at;
}

/** The next part around this one that takes in more. */
export function larger(el: Element): Element | undefined {
  for (let at = el.parentElement; at && at !== document.documentElement; at = at.parentElement) if (hasSize(at) && !sameBox(at, el)) return at;
  return undefined;
}

/** The largest part inside this one. */
export function smaller(el: Element): Element | undefined {
  if (el.matches("pre, table, p, svg, img")) return undefined;
  const inside = [...el.children].filter((c) => shows(c) && hasSize(c) && !/^inline$/.test(getComputedStyle(c).display));
  const best = inside.sort((a, b) => lengthOf(b.textContent) - lengthOf(a.textContent))[0];
  return best && sameBox(best, el) ? smaller(best) ?? undefined : best;
}

export function beside(el: Element, step: 1 | -1): Element | undefined {
  for (let at: Element | null = el; at && at !== document.body; at = at.parentElement) {
    for (let next = step > 0 ? at.nextElementSibling : at.previousElementSibling; next; next = step > 0 ? next.nextElementSibling : next.previousElementSibling) {
      if (shows(next) && hasSize(next) && !next.matches("chatleaf-ui")) return next;
    }
  }
  return undefined;
}
