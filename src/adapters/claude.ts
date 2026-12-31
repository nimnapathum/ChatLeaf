import { clean, type Rule, type Tools } from "../core/cleaner";
import { drawing } from "./drawing";
import { inPageOrder, isPicture, outermost, picturesInButton, scrollerFrom, viewOf, plainText } from "./shared";
import type { SectionRef, SiteAdapter } from "./types";

/**
 * Everything ChatLeaf knows about Claude's page is in this file.
 * It comes from a structure report of one chat (31 December 2026) with text, code, a table, an equation,
 * pictures from a web search and a chart. Not seen yet: pictures you uploaded, artifacts and Claude's thinking.
 */
const ROW = '[data-testid="transcript-row"]';
/** Inside a row that has been drawn. A long chat keeps only the rows near the screen. */
const DRAWN = "[data-transcript-row]";
const PROMPT = '[data-testid="user-message"]';
const BUBBLE = ".cds-message-bubble";
const ANSWER = '[data-testid="assistant-message"]';
const WRITING = '[data-is-streaming="true"], [data-perf-row-streaming="true"]';
/** What Claude wrote. */
const WORDS = "[data-reply-words]";
/** Things that Claude puts between its words: pictures, charts, and also notes about its work. */
const EXTRA = "[data-hosted-part]";
const TURN = "[data-turn-key]";
const SCROLLER = "[data-autoscroll-container]";
/** Words for screen readers, and the name above a code block. The code carries its language itself. */
const NOT_WORDS = ".sr-only, [data-chrome]";

const rule: Rule = (el, tools) => {
  if (el.matches(NOT_WORDS)) return [];
  if (el.matches(EXTRA)) return extra(el, tools);
  if (el.tagName === "P" && el.closest(PROMPT)) return plainText(el.textContent ?? "", tools.doc);
  if (el.tagName === "PRE") return code(el, tools.doc);
  if (el.tagName === "BUTTON") return picturesInButton(el, tools);
  return undefined;
};

/** Every line is one block, or a group of lines is. So the lines on the screen count when the text itself has fewer. */
function code(el: Element, doc: Document): Node[] | undefined {
  const source = el.querySelector<HTMLElement>("code");
  const [text, shown] = [source?.textContent ?? "", source?.innerText ?? ""];
  if (!source || shown.trim().split("\n").length <= text.trim().split("\n").length) return undefined;
  const pre = doc.createElement("pre");
  const out = doc.createElement("code");
  out.textContent = shown.replace(/^\n+|\s+$/g, "");
  const language = /(?:^|\s)language-([\w+#.-]+)/.exec(source.className)?.[1];
  if (language && !["text", "plaintext"].includes(language)) out.setAttribute("data-language", language);
  pre.append(out);
  return [pre];
}

/**
 * Pictures and charts are saved. Anything else is named, not copied: it can be Claude's thinking,
 * or something that works only on the page.
 */
function extra(el: Element, tools: Tools): Node[] {
  const { doc, children, picture } = tools;
  const line = (tag: string, text: string) => {
    const p = doc.createElement("p");
    p.appendChild(doc.createElement(tag)).textContent = text;
    return p;
  };
  const charts = [...el.querySelectorAll("figure")].filter((f) => f.querySelector("svg[role='img']"));
  if (charts.length) {
    return charts.flatMap((chart) => {
      const plots = [...chart.querySelectorAll<SVGSVGElement>("svg[role='img']")];
      const [title, note, ...names] = words(chart);
      return [
        ...(title ? [line("strong", title)] : []),
        ...plots.flatMap((plot) => picture(drawing(plot), title || plot.getAttribute("aria-label") || "Chart")),
        ...(note ? [line("span", note)] : []),
        ...(names.length ? [line("span", names.join(", "))] : []), // what the colours stand for
      ];
    });
  }
  const pictures = [...el.querySelectorAll("img")].filter(isPicture);
  if (pictures.length) {
    return [
      ...pictures.flatMap((img) => {
        // The name of its website is in a second button on the same tile.
        const tile = img.closest("button")?.parentElement;
        const caption = tile && tile.querySelectorAll("img").length === 1 ? words(tile, true)[0] : "";
        return picture(img.currentSrc || img.src, img.alt.trim() || caption || "");
      }),
      ...[...el.querySelectorAll("a[href]")].flatMap((a) => children({ childNodes: [a] } as unknown as Node)),
    ];
  }
  const text = words(el, true).join(" ");
  if (!text && !el.querySelector("iframe, canvas, svg[role='img'], video")) return [];
  return [line("em", `Not included: ${text.slice(0, 120) || "a part that works only in Claude"}`)];
}

/** The separate pieces of text that a person sees. Buttons only when asked. */
function words(el: Element, buttons = false): string[] {
  const skip = `.sr-only, [hidden], [aria-hidden="true"], svg, [role="radiogroup"], [role="status"], script, style${buttons ? "" : ", button"}`;
  const out: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const { parentElement, textContent } = walk.currentNode;
    const hidden = parentElement!.closest(skip);
    if (textContent!.trim() && !(hidden && el.contains(hidden))) out.push(textContent!.trim().replace(/\s+/g, " "));
  }
  return out;
}

function promptParts(row: Element): Element[] {
  const text = outermost([...row.querySelectorAll(PROMPT)]);
  const pictures = [...row.querySelectorAll("img")].filter((img) => !text.some((t) => t.contains(img)) && isPicture(img));
  return [...pictures, ...text];
}

function answerParts(row: Element): Element[] {
  const parts = outermost([...row.querySelectorAll(`${ANSWER} ${WORDS}, ${ANSWER} ${EXTRA}`)]);
  // Empty places for parts that may come later say nothing.
  return parts.filter((el) => el.textContent?.trim() || el.querySelector("img, svg, iframe, canvas"));
}

const cleanTitle = (title: string) => title.replace(/\s*[|–-]\s*Claude$/i, "").replace(/^(Claude|New chat)$/i, "").trim();
const place = (row: Element) => Number(row.getAttribute("data-index") ?? NaN);

export const claude: SiteAdapter = {
  name: "Claude",
  matches: (url) => url.hostname === "claude.ai",
  expectsSections: (url) => /^\/(chat|share)\/[\w-]+/.test(url.pathname),
  olderWait: 3000,
  title: () => (cleanTitle(document.title) || words(document.querySelector('[data-testid="chat-title-menu"]') ?? document.createElement("i"), true)[0] || "Claude chat").slice(0, 200),
  view: () => viewOf(claude.scroller(), '[data-testid="chat-input"]', '[data-testid="chat-header"]'),
  scroller: () => scrollerFrom(document.querySelector(SCROLLER), document.querySelector(ROW) ?? undefined),

  listSections() {
    // The rows can stand in another order in the page than on the screen. Their numbers tell.
    const rows = inPageOrder([...document.querySelectorAll(ROW)]);
    if (rows.every((r) => Number.isInteger(place(r)))) rows.sort((a, b) => place(a) - place(b));
    const used = new Map<string, number>();
    const blank = (element: Element): SectionRef => ({ id: "", kind: "content", element, parts: [], loaded: false, writing: false });
    return rows.flatMap((row, i): SectionRef[] => {
      // Claude can keep the last row on the page while those before it are gone.
      const gap = i > 0 && place(row) - place(rows[i - 1]!) > 1 ? [blank(row)] : [];
      if (!row.querySelector(DRAWN)) return [...gap, blank(row)];
      const answer = row.querySelector(ANSWER);
      if (!answer && !row.querySelector(PROMPT)) return gap; // a note of the page itself
      const kind = answer ? "answer" : "prompt";
      const key = row.querySelector(TURN)?.getAttribute("data-turn-key") || row.getAttribute("data-index") || `row-${i}`;
      const times = used.get(`${key}-${kind}`) ?? 0;
      used.set(`${key}-${kind}`, times + 1);
      const parts = answer ? answerParts(row) : promptParts(row);
      return [...gap, {
        id: `${key}-${kind}${times ? `-${times + 1}` : ""}`,
        kind,
        element: row,
        parts,
        ...(!answer && { outline: [...parts, ...row.querySelectorAll(BUBBLE)] }),
        loaded: parts.length > 0,
        writing: !!answer && !!row.querySelector(WRITING),
      }];
    });
  },

  codeGap: () => undefined, // Claude keeps all lines of a code block on the page

  readSection(ref) {
    const { html, pictures } = clean(ref.parts, { rule, idPrefix: ref.id });
    return { section: { id: ref.id, kind: ref.kind, label: ref.kind === "prompt" ? "You" : "Claude", html }, pictures };
  },
};
