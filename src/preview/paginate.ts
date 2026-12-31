/**
 * Splits the document into printed pages. Doing it here, and not leaving it to the browser's
 * print window, is what makes the preview and the PDF the same.
 *
 * Every `split` function works on an element that runs past `limit`. It keeps what fits and returns the rest.
 *   an element: the part for the next page
 *   null:       nothing useful fits, so the whole element should move
 */
type Rest = HTMLElement | null;
type Spot = [Node, number];

let pageHeight = 0;

export function fillPages(blocks: HTMLElement[], newPage: () => HTMLElement) {
  let flow = newPage();
  pageHeight = flow.clientHeight;
  flow.append(...blocks);
  fitWidths(flow);
  for (let pages = 0; pages < 3000; pages++) {
    const limit = flow.getBoundingClientRect().bottom;
    if (![...flow.children].some((el) => bottom(el) > limit + 0.5)) return;
    const rest = splitBox(flow, limit, true);
    if (!rest?.childNodes.length) return;
    flow = newPage();
    flow.append(...rest.childNodes);
  }
}

const bottom = (el: Element) => el.getBoundingClientRect().bottom;
const px = (value: string) => parseFloat(value) || 0;

/** A heading, a question, a line in bold or a line ending in a colon belongs with what follows it. */
function introduces(el: Element | undefined): boolean {
  if (!el) return false;
  if (/^H([1-6]|R)$/.test(el.tagName)) return true;
  if (el.matches(".part-head")) return true;
  if (el.matches(".question")) return el.getBoundingClientRect().height < pageHeight / 3;
  const text = el.textContent?.trim() ?? "";
  const bold = el.children.length === 1 && el.firstElementChild!.matches("strong") && el.firstElementChild!.textContent?.trim() === text && !!text;
  return el.matches("p, .line") && (bold || text.endsWith(":")) && el.getBoundingClientRect().height < pageHeight / 6;
}

/** For anything that holds blocks: the page itself, lists, quotes and questions. */
function splitBox(box: HTMLElement, limit: number, atTop: boolean): Rest {
  const style = getComputedStyle(box);
  const inner = limit - px(style.paddingBottom) - px(style.borderBottomWidth);
  const kids = [...box.children] as HTMLElement[];
  const at = kids.findIndex((k) => bottom(k) > inner + 0.5);
  if (at < 0) return null;
  const kid = kids[at]!;
  // With only a heading above it, there is no better place to go.
  const first = atTop && kids.slice(0, at).every(introduces);
  const part = split(kid, inner, first);

  let from = at;
  if (!part && first) {
    // Taller than a whole page and cannot be cut: make it smaller, then go on with what follows.
    shrink(kid, inner - kid.getBoundingClientRect().top);
    if (bottom(kid) <= inner + 0.5) return splitBox(box, limit, atTop);
    if (at === kids.length - 1) return null;
    from = at + 1;
  } else if (!part) {
    while (from > 0 && introduces(kids[from - 1])) from--;
    if (from === 0) return null;
  }
  const tail = rest(box, kids, part ? at + 1 : from);
  if (part) tail.prepend(part);
  if (box.tagName === "OL") (tail as HTMLOListElement).start = (box as HTMLOListElement).start + (part ? at : from);
  return tail;
}

function emptyCopy(box: HTMLElement): HTMLElement {
  const copy = box.cloneNode(false) as HTMLElement;
  copy.classList.add("continued");
  copy.removeAttribute("id"); // links lead to the first part
  box.classList.add("cut");
  return copy;
}

function rest(box: HTMLElement, kids: HTMLElement[], from: number): HTMLElement {
  const copy = emptyCopy(box);
  copy.append(...kids.slice(from));
  return copy;
}

function split(el: HTMLElement, limit: number, atTop: boolean): Rest {
  const small = el.getBoundingClientRect().height <= pageHeight / 2;
  switch (el.tagName) {
    case "TABLE":
      return small && !atTop ? null : splitTable(el as HTMLTableElement, limit, atTop);
    case "PRE":
      return small && !atTop ? null : splitText(el, limit, atTop, 3);
    case "UL": case "OL": case "LI": case "BLOCKQUOTE": case "SECTION":
      return splitBox(el, limit, atTop);
    case "P":
      return splitText(el, limit, atTop, 2);
    case "DIV":
      return el.matches(".line") ? splitText(el, limit, atTop, 2) : null;
  }
  return null;
}

/** Places where a line may end: after a space, or in code only after a line break. */
function breaks(el: HTMLElement, code: boolean): Spot[] {
  const spots: Spot[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) =>
    n instanceof Element && n.matches(".equation, .inline-equation") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeName === "BR") spots.push([n.parentNode!, [...n.parentNode!.childNodes].indexOf(n as ChildNode) + 1]);
    else if (n.nodeType === Node.TEXT_NODE) for (const m of n.textContent!.matchAll(code ? /\n/g : /\s+/g)) spots.push([n, m.index + m[0].length]);
  }
  return spots;
}

/** Cuts between lines, and leaves at least `least` lines on both sides. */
function splitText(el: HTMLElement, limit: number, atTop: boolean, least: number): Rest {
  const style = getComputedStyle(el);
  const line = px(getComputedStyle(el.matches("pre") ? el.querySelector("code") ?? el : el).lineHeight) || 20;
  const range = document.createRange();
  range.selectNodeContents(el);
  // A range measures the letters. The line itself reaches a little lower.
  const letters = Math.min(line, range.getClientRects()[0]?.height ?? line);
  const inner = limit - px(style.paddingBottom) - px(style.borderBottomWidth) - (line - letters) / 2;
  const { top, bottom: end } = range.getBoundingClientRect();
  const code = el.tagName === "PRE";
  const bottomAt = (spots: Spot[], at: number) => {
    // Browsers disagree about the height of an empty line of code. So measure to the last line with text, and count the empty ones.
    let empty = 0;
    for (; code && at > 0; at--, empty++) {
      range.setStart(...spots[at - 1]!);
      range.setEnd(...spots[at]!);
      const words = range.toString();
      if (!words.endsWith("\n") || words.trim()) break;
    }
    range.setStart(el, 0);
    range.setEnd(...spots[at]!);
    return range.getBoundingClientRect().bottom + empty * line;
  };
  const lastAbove = (spots: Spot[], max: number): number => {
    let low = 0, high = spots.length; // the first spot that is too low
    while (low < high) {
      const middle = (low + high) >> 1;
      if (bottomAt(spots, middle) <= max + 0.5) low = middle + 1;
      else high = middle;
    }
    return low - 1;
  };
  let spots = breaks(el, code);
  let at = lastAbove(spots, Math.min(inner, end - least * line + 1));
  const kept = at >= 0 ? Math.round((bottomAt(spots, at) - top) / line) : 0;
  if (kept < least) {
    if (!atTop) return null;
    at = lastAbove(spots, inner);
    if (at < 0 && code) at = lastAbove((spots = breaks(el, false)), inner); // one very long line
    if (at < 0) return null;
  }
  range.setStart(...spots[at]!);
  range.setEnd(el, el.childNodes.length);
  const tail = emptyCopy(el);
  tail.append(range.extractContents());
  return tail.textContent?.trim() || tail.querySelector("img") ? tail : null;
}

/** Cuts between rows, and repeats the header row. */
function splitTable(table: HTMLTableElement, limit: number, atTop: boolean): Rest {
  const rows = [...table.rows];
  const header = rows.length > 1 && [...rows[0]!.cells].every((c) => c.tagName === "TH") ? rows[0]! : undefined;
  const first = header ? 1 : 0;
  let at = rows.findIndex((r) => bottom(r) > limit + 0.5);
  if (at < 0) return null;
  if (at - first < 2 && !atTop) return null;

  // Both parts keep the same column widths.
  const widths = [...rows[0]!.cells].map((c) => c.getBoundingClientRect().width);
  const fix = (row: HTMLTableRowElement | undefined) => widths.forEach((w, i) => { if (row?.cells[i]) row.cells[i]!.style.width = `${w}px`; });
  fix(rows[0]);

  const tail = emptyCopy(table);
  const body = tail.appendChild(document.createElement("tbody"));
  if (header) body.append(header.cloneNode(true));
  if (at <= first) {
    // One row is taller than the page, so its cells are cut.
    const row = rows[first]!;
    const next = row.cloneNode(false) as HTMLTableRowElement;
    let cut = false;
    for (const cell of [...row.cells]) {
      const part = bottomOfText(cell) > limit - px(getComputedStyle(cell).paddingBottom) ? splitText(cell, limit, true, 1) : null;
      if (part) cut = true;
      next.append(part ?? cell.cloneNode(false));
    }
    if (!cut) return null;
    body.append(next);
    at = first + 1;
  } else if (!header) fix(rows[at]);
  body.append(...rows.slice(at));
  return tail;
}

function bottomOfText(el: Element) {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect().bottom;
}

/** Nothing may be cut off at the side: wide tables and equations get smaller text. */
function fitWidths(root: HTMLElement) {
  const smaller = (el: HTMLElement, ratio: number, least: number) => {
    if (ratio < 0.995) el.style.fontSize = `${px(getComputedStyle(el).fontSize) * Math.max(least, ratio * 0.985)}px`;
  };
  root.querySelectorAll<HTMLElement>(".inline-equation").forEach((el) => {
    const room = (el.closest("p, .line, td, th, li, h1, h2, h3, h4, h5, h6") ?? root).clientWidth;
    const widest = Math.max(0, ...[...el.querySelectorAll<HTMLElement>(".base")].map((b) => b.getBoundingClientRect().width));
    if (!el.closest("td, th") && widest > room) smaller(el, room / widest, 0.4);
  });
  root.querySelectorAll<HTMLElement>(".equation").forEach((el) => {
    // KaTeX lets an equation run on in one line; its parts say how wide it really is.
    const width = () => {
      const parts = [...el.querySelectorAll<HTMLElement>(".katex-html > *")].map((b) => b.getBoundingClientRect());
      return Math.max(1, parts.length ? Math.max(...parts.map((b) => b.right)) - Math.min(...parts.map((b) => b.left)) : el.scrollWidth);
    };
    // Much too long: go on to another line after a plus or equals sign, which reads better than tiny symbols.
    if (el.clientWidth / width() < 0.75) el.classList.add("wrapped");
    smaller(el, el.clientWidth / width(), 0.4);
  });
  root.querySelectorAll("table").forEach((table) => {
    const room = table.parentElement!.clientWidth;
    smaller(table, room / table.offsetWidth, 0.62);
    if (table.offsetWidth > room + 1) table.classList.add("squeezed");
  });
}

function shrink(el: HTMLElement, room: number) {
  const ratio = (room / el.getBoundingClientRect().height) * 0.97;
  if (ratio >= 1) return;
  const pictures = el.matches("img") ? [el] : [...el.querySelectorAll<HTMLElement>("img")];
  if (pictures.length) pictures.forEach((img) => (img.style.width = `${img.getBoundingClientRect().width * ratio}px`));
  else el.style.fontSize = `${px(getComputedStyle(el).fontSize) * ratio}px`;
}
