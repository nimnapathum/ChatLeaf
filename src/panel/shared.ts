import type { ExportDoc, PictureRef } from "../core/export-doc";
import { fileName } from "../core/pictures";
import type { Copy } from "../core/rich-text";
import { putOnClipboard } from "../core/rich-text";
import type { Box, Draft, Panel } from "./panel";

export const plural = (n: number, word: string) => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;
export const join = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0] ?? "");

export function boxOf(parts: Element[]): Box {
  const all = parts.map((p) => p.getBoundingClientRect());
  const boxes = all.filter((b) => b.width || b.height);
  const use = boxes.length ? boxes : all;
  return {
    top: Math.min(...use.map((b) => b.top)), left: Math.min(...use.map((b) => b.left)),
    right: Math.max(...use.map((b) => b.right)), bottom: Math.max(...use.map((b) => b.bottom)),
  };
}

/** What a formatted copy cannot carry. */
export const losses = ({ lost, equations }: Copy) => [
  lost ? `${plural(lost, "picture")} left out. Save Markdown or PDF keeps pictures.` : "",
  equations ? `${equations === 1 ? "The equation is" : "Equations are"} copied as LaTeX.` : "",
];

/**
 * Copies, and says so. The browser allows copying only soon after a click, and loading code or pictures
 * can take longer than that. Then it asks for one more click.
 */
export async function copyAndTell(panel: Panel, what: { html?: string; text: string }, title: string, notes: string[]): Promise<void> {
  const detail = [what.html === undefined ? "" : "Paste it into Word, Google Docs or an email. Plain text editors get Markdown.", ...notes].filter(Boolean).join(" ");
  if (await putOnClipboard(what).then(() => true, () => false)) return panel.note(title, detail);
  panel.problem("The text is ready to copy", "The browser needs one more click before it allows that.", [
    { label: "Copy now", run: () => void putOnClipboard(what).then(() => panel.note(title, detail), () => panel.note("The browser did not allow copying", "Use Save Markdown instead.")) },
    { label: "Cancel", run() {} },
  ]);
}

/** What the card shows about a document. */
export function describe(doc: ExportDoc, pictures: PictureRef[]): Draft & { count: (selector: string) => number } {
  const page = document.implementation.createHTMLDocument("").body;
  const title = page.appendChild(page.ownerDocument.createElement("h1"));
  title.textContent = doc.title;
  for (const section of doc.sections) {
    if (section.label) {
      const who = page.appendChild(page.ownerDocument.createElement("p"));
      who.className = "who";
      who.textContent = section.label;
    }
    page.insertAdjacentHTML("beforeend", section.html);
  }
  const words = (page.textContent ?? "").split(/\s+/).filter(Boolean).length;
  for (const img of page.querySelectorAll("img")) {
    const src = pictures.find((p) => p.id === img.getAttribute("data-asset"))?.src;
    if (src) img.src = src;
  }
  const count = (selector: string) => page.querySelectorAll(selector).length;
  const contents = [plural(words, "word"), ...([["picture", pictures.length], ["table", count("table")], ["code block", count("pre")], ["equation", count("[data-tex]")]] as const)
    .filter(([, n]) => n).map(([word, n]) => plural(n, word))];
  return { name: fileName(doc.title) || "chat", about: `${join(contents)}.`, html: page.innerHTML, count };
}

export function reportSaved(panel: Panel, name: string, { assets, linked }: ExportDoc) {
  const online = Object.keys(linked).length;
  panel.note(`Saved ${name}`, [
    assets.length ? `It holds the text and ${plural(assets.length, "picture")}.` : "",
    "Find it in your downloads.",
    online ? `${plural(online, "picture")} could not be copied, so the file links to ${online === 1 ? "it" : "them"} online.` : "",
  ].filter(Boolean).join(" "));
}
