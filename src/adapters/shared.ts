import type { Rule } from "../core/cleaner";

export const outermost = (found: Element[]) => found.filter((el) => !found.some((other) => other !== el && other.contains(el)));
export const inPageOrder = (found: Element[]) => [...found].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

/** Prompts are plain text, where line breaks matter. */
export function plainText(text: string, doc: Document): Node[] {
  return text.trim().split(/\n\s*\n/).filter(Boolean).map((block) => {
    const p = doc.createElement("p");
    block.split("\n").forEach((line, i) => {
      if (i) p.append(doc.createElement("br"));
      p.append(line);
    });
    return p;
  });
}

/** Small images are icons. */
export const isPicture = (img: Element) => img.getBoundingClientRect().width >= 64;

/** A button is left out, but not a picture that opens larger when pressed. */
export const picturesInButton: Rule = (el, { children }) =>
  [...el.querySelectorAll("img")].filter(isPicture).flatMap((img) => children({ childNodes: [img] } as unknown as Node));

/** The part that really scrolls, starting from the one the website marks. In a short chat, none does. */
export function scrollerFrom(known: Element | null, message: Element | undefined): Element {
  for (let el = known ?? message?.parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  }
  const page = document.scrollingElement ?? document.documentElement;
  return known && page.scrollHeight <= page.clientHeight + 1 ? known : page;
}

/** Where the chat shows, without a bar above it or a message box that lies over it. */
export function viewOf(scroller: Element, inputs: string, header?: string) {
  const width = document.documentElement.clientWidth;
  const box = scroller === document.scrollingElement ? new DOMRect(0, 0, width, innerHeight) : scroller.getBoundingClientRect();
  let bottom = Math.min(box.bottom, innerHeight);
  // The frame around the message box is the largest part that lies in the lower half and does not hold the chat.
  let input = [...document.querySelectorAll(inputs)].find((el) => el.getBoundingClientRect().height > 0);
  for (; input && !input.contains(scroller); input = input.parentElement ?? undefined) {
    const { top, height } = input.getBoundingClientRect();
    if (height && top > box.top + box.height / 2) bottom = Math.min(bottom, top);
  }
  const bar = header ? document.querySelector(header)?.getBoundingClientRect() : undefined;
  const top = bar?.height && bar.top <= box.top + 1 && bar.bottom < box.top + box.height / 2 ? Math.max(box.top, bar.bottom) : box.top;
  return { top: Math.max(0, top), left: Math.max(0, box.left), right: Math.min(box.right, width), bottom };
}
