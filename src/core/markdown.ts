import TurndownService from "turndown";
import type { ExportDoc } from "./export-doc";

/** How each picture appears: a path or address, or undefined when it was left out. */
export type PicturePath = (assetId: string) => string | undefined;

const inCell = (node: Node) => !!(node as Element).closest?.("td, th");

function converter(hasMath: boolean, picture: PicturePath) {
  const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*", hr: "---" });

  const escape = td.escape.bind(td);
  td.escape = (text) => {
    // Text that looks like HTML or an entity would otherwise disappear or change.
    let out = escape(text).replace(/<(?=[a-z/!?])/gi, "\\<").replace(/&(?=#?\w+;)/g, "\\&");
    if (hasMath) out = out.replace(/\$/g, "\\$");
    return out;
  };

  const equation = (el: Element) => {
    let tex = el.getAttribute("data-tex")!;
    if (inCell(el)) tex = tex.replace(/\\\|/g, "\\Vert ").replace(/\|/g, "\\vert ").replace(/\s*\n\s*/g, " ");
    if (el.hasAttribute("data-display") && !inCell(el)) return `\n\n$$\n${tex}\n$$\n\n`;
    return `$${tex}$`;
  };
  td.addRule("equation", { filter: (n) => n.hasAttribute("data-tex"), replacement: (_c, n) => equation(n as Element) });

  td.addRule("picture", {
    filter: "img",
    replacement: (_c, node) => {
      const el = node as Element;
      const alt = (el.getAttribute("alt") || "Picture").replace(/[[\]\\]/g, "\\$&").replace(/\s+/g, " ");
      const path = picture(el.getAttribute("data-asset") ?? "");
      return path ? `![${alt}](${path})` : `*(Picture not included: ${td.escape(el.getAttribute("alt") || "no description")})*`;
    },
  });

  td.addRule("codeBlock", {
    filter: "pre",
    replacement: (_c, node) => {
      const code = node.textContent ?? "";
      const longest = Math.max(2, ...[...code.matchAll(/^\s*(`{3,})/gm)].map((m) => m[1]!.length));
      const fence = "`".repeat(longest + 1);
      const language = (node as Element).querySelector("code")?.getAttribute("data-language") ?? "";
      return `\n\n${fence}${language}\n${code}\n${fence}\n\n`;
    },
  });

  // A number at the start needs no escape in a heading.
  td.addRule("heading", {
    filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
    replacement: (content, node) => `\n\n${"#".repeat(Number(node.nodeName[1]))} ${content.replace(/^(\d+)\\\./, "$1.")}\n\n`,
  });

  td.addRule("struck", { filter: ["del"], replacement: (content) => `~~${content}~~` });
  td.addRule("keepHtml", { filter: ["sub", "sup"], replacement: (content, node) => `<${node.nodeName.toLowerCase()}>${content}</${node.nodeName.toLowerCase()}>` });

  td.addRule("listItem", {
    filter: "li",
    replacement: (content, node, options) => {
      const list = node.parentNode as Element;
      const index = [...list.children].indexOf(node as Element);
      const marker = list.nodeName === "OL" ? `${Number(list.getAttribute("start") ?? 1) + index}. ` : `${options.bulletListMarker} `;
      const text = content.trim().replace(/\n(?!\n|$)/g, `\n${" ".repeat(marker.length)}`);
      return `${marker}${text}${node.nextSibling ? "\n" : ""}`;
    },
  });

  // Cells hold a single line, so everything in them is made to fit one.
  const cell = (content: string) => ` ${content.trim().replace(/\s*\n\s*/g, "<br>").replace(/(?<!\\)\|/g, "\\|")} |`;
  td.addRule("cell", { filter: ["th", "td"], replacement: cell });
  td.addRule("row", {
    filter: "tr",
    replacement: (content, node) => {
      const cells = [...(node as HTMLTableRowElement).cells];
      if (node.previousSibling) return `|${content}\n`;
      const width = Math.max(...[...(node as Element).closest("table")!.rows].map((r) => r.cells.length));
      const rule = `|${" --- |".repeat(width)}\n`;
      return cells.every((c) => c.nodeName === "TH") ? `|${content}${"  |".repeat(width - cells.length)}\n${rule}` : `|${"  |".repeat(width)}\n${rule}|${content}\n`;
    },
  });
  td.addRule("tableParts", { filter: ["tbody", "thead"], replacement: (content) => content });
  td.addRule("table", { filter: "table", replacement: (content) => `\n\n${content.trim()}\n\n` });
  return td;
}

export function toMarkdown(doc: ExportDoc, picture: PicturePath): string {
  const hasMath = doc.sections.some((s) => s.html.includes("data-tex="));
  const td = converter(hasMath, picture);
  const date = doc.exportedAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const several = doc.sections.length > 1;
  const parts = doc.sections.map((s) => {
    const text = td.turndown(s.html).trim();
    return several && s.label ? `**${s.label}:**\n\n${text}` : text;
  });
  const head = `# ${td.escape(doc.title)}\n\nSaved from [${doc.sourceName}](${doc.sourceUrl}) on ${date}`;
  return [head, ...parts].join("\n\n---\n\n") + "\n";
}
