import type { Asset, ExportDoc } from "./export-doc";
import { toMarkdown } from "./markdown";

/** What goes on the clipboard: each app takes the kind it knows. */
export type Copy = { html: string; text: string; /** Pictures that could not come along. */ lost: number; equations: number };

/** Word processors and mail drop style sheets, so every part carries its own look. */
const LOOK: [string, string][] = [
  ["p, li, blockquote, td, th", "line-height:1.5"],
  ["p", "margin:0 0 10pt"],
  ["h1, h2, h3, h4, h5, h6", "margin:14pt 0 6pt;font-weight:bold;line-height:1.3"],
  ["h1", "font-size:18pt"], ["h2", "font-size:15pt"], ["h3", "font-size:13pt"], ["h4, h5, h6", "font-size:11pt"],
  ["a", "color:#0b5f86"],
  ["table", "border-collapse:collapse;margin:0 0 12pt"],
  ["td, th", "border:1px solid #b9c4c9;padding:5px 9px;text-align:left;vertical-align:top"],
  ["th", "background-color:#eef1f2;font-weight:bold"],
  ["pre", "margin:0 0 12pt;padding:10px 12px;background-color:#f1f4f5;font-family:Consolas,Menlo,'Courier New',monospace;font-size:10pt;line-height:1.45;white-space:pre-wrap"],
  ["code", "font-family:Consolas,Menlo,'Courier New',monospace"],
  [":not(pre) > code", "background-color:#eef1f2"],
  ["blockquote", "margin:0 0 12pt;padding-left:12px;border-left:3px solid #b9c4c9"],
];
/** Mail and documents become slow, or refuse, with more than this. */
const MOST = 12_000_000;
const WIDEST = 620;

export async function richText(doc: ExportDoc): Promise<Copy> {
  const { body } = document.implementation.createHTMLDocument("");
  const page = body.ownerDocument;
  for (const section of doc.sections) {
    if (doc.sections.length > 1 && section.label) {
      const who = body.appendChild(page.createElement("p"));
      who.appendChild(page.createElement("strong")).textContent = `${section.label}:`;
    }
    body.insertAdjacentHTML("beforeend", section.html);
  }
  let lost = 0, used = 0;
  for (const img of body.querySelectorAll("img")) {
    const id = img.getAttribute("data-asset") ?? "";
    const asset = doc.assets.find((a) => a.id === id);
    const ready = asset ? await forPasting(asset).catch(() => undefined) : undefined;
    const src = ready?.src ?? doc.linked[id];
    img.removeAttribute("data-asset");
    if (!src || used + src.length > MOST) {
      lost++;
      const note = page.createElement("em");
      note.textContent = `[Picture not included${img.alt ? `: ${img.alt}` : ""}]`;
      img.replaceWith(note);
      continue;
    }
    used += src.length;
    img.setAttribute("src", src);
    if (ready) {
      const width = Math.min(WIDEST, ready.width);
      img.setAttribute("width", String(Math.round(width)));
      img.setAttribute("height", String(Math.round((ready.height * width) / ready.width)));
    }
  }
  const equations = body.querySelectorAll<HTMLElement>("[data-tex]");
  equations.forEach((el) => {
    const mark = el.hasAttribute("data-display") ? "$$" : "$";
    el.textContent = `${mark}${el.getAttribute("data-tex")}${mark}`;
    if (mark === "$$" && !el.closest("p, li, td, th")) {
      const p = page.createElement("p");
      el.before(p);
      p.append(el);
    }
  });
  body.querySelectorAll("pre code").forEach((code) => code.replaceWith(...code.childNodes));
  for (const [selector, look] of LOOK) body.querySelectorAll<HTMLElement>(selector).forEach((el) => el.setAttribute("style", [el.getAttribute("style"), look].filter(Boolean).join(";")));
  for (const el of body.querySelectorAll("*")) for (const { name } of [...el.attributes]) if (name.startsWith("data-")) el.removeAttribute(name);
  return {
    html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">${body.innerHTML}</div>`,
    text: toMarkdown(doc, (id) => doc.linked[id]), lost, equations: equations.length,
  };
}

/** Few programs can paste newer kinds of pictures, and none a drawing. Those become PNG. */
async function forPasting({ type, data }: Asset): Promise<{ src: string; width: number; height: number }> {
  const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type });
  let source: CanvasImageSource & { width: number; height: number }, scale = 1;
  if (type === "image/svg+xml") {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    try {
      img.src = url;
      await img.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
    if (!img.naturalWidth) throw new Error("A drawing without a size");
    [img.width, img.height] = [img.naturalWidth, img.naturalHeight];
    source = img;
    scale = 2; // sharp in print
  } else source = await createImageBitmap(blob);
  const { width, height } = source;
  if (/^image\/(png|jpeg|gif)$/.test(type)) return { src: await dataUrl(blob), width, height };
  const canvas = Object.assign(document.createElement("canvas"), { width: width * scale, height: height * scale });
  canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL("image/png"), width, height };
}

const dataUrl = (blob: Blob) => new Promise<string>((done, failed) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result as string);
  reader.onerror = () => failed(reader.error);
  reader.readAsDataURL(blob);
});

export const putOnClipboard = ({ html, text }: { html?: string; text: string }) => (html === undefined
  ? navigator.clipboard.writeText(text)
  : navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]));
