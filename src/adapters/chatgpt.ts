import { clean, type Rule, type Tools } from "../core/cleaner";
import { LINES_MISSING, LongCode, type Codes, type Measure, type Piece } from "../core/long-code";
import type { SectionRef, SiteAdapter } from "./types";

/**
 * Everything ChatLeaf knows about ChatGPT's page is in this file.
 * Class names are generated, so none are used.
 *
 * SHELL is the signed-in app. PAGE is a public shared chat, checked on 31 December 2026.
 * SHELL comes from a structure report of one signed-in chat (31 December 2026) and, for code blocks
 * and pictures, from what other open source projects have written down about the same app.
 *
 * Answers come in two kinds of markup:
 *   older: ordinary tags such as <strong> and <thead>
 *   newer: parts marked data-d-component, where bold is only a style and table headers sit in <tbody>
 */
const SHELL = {
  /** One question and its answer. A long chat holds only the turns near the screen. */
  turn: "[data-turn-key]",
  prompt: "[data-chatgpt-search-unit-key]:has([data-user-message-bubble]), [data-user-message-bubble]",
  bubble: "[data-user-message-bubble]",
  promptText: '[data-user-message-bubble] [dir="auto"], [data-user-message-bubble] .whitespace-pre-wrap',
  answer: '[data-response-body], [data-markdown-text-style="assistant-message"], [data-testid="generated-image-gallery"]',
  /** Closed or invisible parts, and the grey notes ChatGPT writes while it works. */
  unseen: '[hidden], [aria-hidden="true"], [data-open="false"], [data-markdown-text-tone="tertiary"]',
  /** Appears on an answer when it is finished. */
  finished: '[data-talvt-turn-state="complete"], [data-chatgpt-selection-message-id]',
  title: "[data-chat-title-menu]",
  scroller: "[data-app-action-timeline-scroll]",
  header: "[data-app-shell-titlebar]",
  footer: "[data-thread-scroll-footer]",
};
const PAGE = {
  message: "[data-message-role]",
  role: "data-message-role",
  answer: "[data-assistant-markdown-root]",
  answerPictures: "[data-public-image-viewer]",
  prompt: "[data-user-message-bubble]",
  promptFiles: "[data-user-file-attachments]",
  promptText: "[data-user-message-copy]",
  reasoning: "[data-assistant-reasoning-summary]",
};
/** Markup that other export tools read. Not yet seen by us; kept in case some accounts get it. */
const TURN_PAGE = {
  message: "[data-turn]",
  role: "data-turn",
  answer: ".markdown",
  prompt: "[data-testid='collapsible-user-message-content'], .whitespace-pre-wrap",
};
const OLD_PAGE = {
  message: "[data-message-author-role]",
  role: "data-message-author-role",
  answer: ".markdown",
  prompt: ".whitespace-pre-wrap",
};

/** Icons that carry meaning, for example in a comparison table. The rest are decoration. */
const ICONS: [RegExp, string][] = [
  [/^check/, "✓"], [/^(x|close|cross)\b/, "✗"], [/^(warning|alert)/, "⚠"],
  [/^arrow-down$/, "↓"], [/^arrow-up$/, "↑"], [/^arrow-right$/, "→"], [/^arrow-left$/, "←"],
];

const part = (el: Element) => el.getAttribute("data-d-component");

const ruleFor = (ref: SectionRef, codes: Codes): Rule => (el, tools) => {
  const { doc, children } = tools;
  if (el.matches(PAGE.reasoning) || isCodeLabel(el)) return [];
  if (el.matches(PAGE.promptText) || el.matches(TURN_PAGE.prompt) || el.matches(SHELL.promptText)) return promptText(el, doc);

  switch (el.getAttribute("data-markdown-copy")) {
    case "exclude":
      if (el.querySelector("[data-dil-response]")) break; // never drop a whole answer
      return [];
    case "inline-code": {
      const code = doc.createElement("code");
      code.textContent = el.textContent;
      return [code];
    }
    case "code-block":
      return codeEditor(el, doc, codeOf(ref, el, codes));
  }
  if (el.matches("[data-image-preview-tile], [data-testid='generated-image-preview']")) return pictureTile(el, tools);
  if (el.tagName === "BUTTON" && !part(el)) {
    // A picture that opens larger when pressed. Small images in buttons are icons.
    return [...el.querySelectorAll("img")].filter((img) => img.getBoundingClientRect().width >= 64).flatMap((img) => children({ childNodes: [img] } as unknown as Node));
  }

  if (el.tagName === "A") {
    const href = el.getAttribute("href");
    if (el.hasAttribute("hidden") || !href?.includes("utm_source=chatgpt.com")) return undefined;
    const url = new URL(href, el.baseURI);
    url.searchParams.delete("utm_source");
    const a = doc.createElement("a");
    a.href = url.href;
    a.append(...children(el));
    return a.textContent?.trim() ? [a] : [];
  }

  switch (part(el)) {
    case "icon": {
      const mark = ICONS.find(([name]) => name.test(el.getAttribute("data-icon-name") ?? ""))?.[1];
      return mark ? [doc.createTextNode(mark)] : [];
    }
    case "favicon":
      return [];
    case "popover-trigger":
      return el.querySelector("a") ? undefined : source(el, doc);
    case "text":
      return el.hasAttribute("data-d-inline") ? styledText(el, doc, children(el)) : undefined;
    case "row": {
      // Things side by side become one line, unless one of them is a table, list or code block.
      if (el.querySelector("table, ul, ol, pre, blockquote, [data-d-block]")) return undefined;
      const line = doc.createElement("p");
      [...el.childNodes].forEach((child) => {
        const inside = children({ childNodes: [child] } as unknown as Node).flatMap(unwrap);
        if (!inside.some((n) => n.textContent?.trim() || n.nodeName === "IMG" || (n as Element).hasAttribute?.("data-tex"))) return;
        if (line.childNodes.length) line.append(" ");
        line.append(...inside);
      });
      return line.childNodes.length ? [line] : [];
    }
  }
  return undefined;
};

const CODE = '[data-markdown-copy="code-block"]';
const codeBlocks = (ref: SectionRef) => ref.parts.flatMap((p) => [...(p.matches(CODE) ? [p] : []), ...p.querySelectorAll(CODE)]);
const editorOf = (block: Element) => block.querySelector("[data-language], [role='textbox'], .cm-content") ?? block.querySelector("pre code, pre");

function codeOf(ref: SectionRef, block: Element, codes: Codes): LongCode {
  const key = `${ref.id}#${codeBlocks(ref).indexOf(block)}`;
  if (!codes.has(key)) codes.set(key, new LongCode());
  return codes.get(key)!;
}

/** The screen position that places inside the code are counted from. */
const zeroOf = (editor: Element) => (editor.firstElementChild ?? editor).getBoundingClientRect().top;

/** The lines that the editor shows now. It leaves a gap in place of lines that are far off the screen. */
function pieces(editor: Element): { list: Piece[]; measure: Measure } {
  const list: Piece[] = [];
  const heights: number[] = [];
  const lines = [...editor.children];
  const zero = zeroOf(editor);
  let end = zero;
  let open: Piece | undefined;
  lines.forEach((line, i) => {
    const box = line.getBoundingClientRect();
    end = box.bottom;
    if (line.matches(".cm-gap")) return void (open = undefined);
    heights.push(box.height);
    if (!open) list.push((open = { lines: [], tops: [], bottom: 0, first: i === 0, last: false }));
    // In a line of thousands of letters, the editor also leaves out the part at the side.
    open.lines.push((line.textContent ?? "").replace(/\u200b/g, "") + (line.querySelector(":scope > div") ? ` ${LINES_MISSING}` : ""));
    open.tops.push(box.top - zero);
    open.bottom = box.bottom - zero;
    open.last = i === lines.length - 1;
  });
  const low = Math.min(...heights), even = Math.max(...heights) - low < 1;
  const average = heights.reduce((a, b) => a + b, 0) / heights.length;
  return { list, measure: { lineHeight: heights.length ? (even ? average : low) : 0, height: end - zero, even } };
}

/** Code in the signed-in app sits in a text editor, one element per line. */
function codeEditor(el: Element, doc: Document, memory: LongCode): Node[] {
  const editor = editorOf(el);
  if (!editor) return [];
  const lines = [...editor.children];
  const byLine = lines.length > 0 && lines.every((l) => l.tagName === "DIV");
  let text = editor.textContent ?? "";
  if (byLine) {
    const { list, measure } = pieces(editor);
    memory.add(list, measure);
    ({ text } = memory);
  }
  const label = el.querySelector('[data-markdown-copy="exclude"] span')?.textContent?.trim().toLowerCase() ?? "";
  const language = editor.getAttribute("data-language") ?? /(?:^|\s)language-([\w+#.-]+)/.exec(editor.className)?.[1] ?? label;
  const pre = doc.createElement("pre");
  const code = doc.createElement("code");
  code.textContent = text.replace(/\u200b/g, "").replace(/^\n+|\s+$/g, "");
  if (/^[\w+#.-]+$/.test(language) && !["text", "plaintext", "code"].includes(language)) code.setAttribute("data-language", language);
  if (text.includes(LINES_MISSING)) code.setAttribute("data-incomplete", "");
  pre.append(code);
  return code.textContent ? [pre] : [];
}

/** One picture. The page may draw it more than once, for example as a soft background. */
function pictureTile(el: Element, { picture }: Tools): Node[] {
  const usable = [...el.querySelectorAll("img")].filter((i) => /^(blob:|data:image\/|https?:)/.test(i.currentSrc || i.src));
  const img = usable.find((i) => !i.closest('[aria-hidden="true"]') && i.alt.trim()) ?? usable.find((i) => !i.closest('[aria-hidden="true"]')) ?? usable[0];
  if (img) return picture(img.currentSrc || img.src, img.alt);
  for (const inner of el.querySelectorAll("*")) {
    const url = /url\("?((?:blob:|https?:|data:image\/)[^")]+)/.exec(getComputedStyle(inner).backgroundImage)?.[1];
    if (url) return picture(url, "");
  }
  return picture("", "");
}

/** The language name shown above a code block. The code itself already carries it. */
function isCodeLabel(el: Element) {
  const next = el.nextElementSibling;
  const language = next?.tagName === "PRE" && next.querySelector("code")?.getAttribute("data-code-language");
  return !!language && el.textContent?.trim().toLowerCase() === language.toLowerCase();
}

const unwrap = (n: Node): Node[] => (/^(P|H[1-6])$/.test(n.nodeName) ? [...n.childNodes] : [n]);

/** A small source label. Its full address appears only on hover, so this links to the website. */
function source(el: Element, doc: Document): Node[] {
  const text = el.textContent?.trim();
  if (!text) return [];
  const icon = el.querySelector("img")?.getAttribute("src");
  let site: URL | undefined;
  try {
    site = new URL(new URL(icon ?? "", el.baseURI).searchParams.get("domain") ?? "");
  } catch { /* No address on the page: keep the name alone. */ }
  if (!site || !/^https?:$/.test(site.protocol)) return [doc.createTextNode(` (${text})`)];
  const a = doc.createElement("a");
  a.href = site.href;
  a.textContent = text;
  return [doc.createTextNode(" ("), a, doc.createTextNode(")")];
}

function styledText(el: Element, doc: Document, inside: Node[]): Node[] {
  const own = getComputedStyle(el);
  const outer = el.parentElement ? getComputedStyle(el.parentElement) : undefined;
  const heavy = (s?: CSSStyleDeclaration) => !!s && (s.fontWeight === "bold" || Number(s.fontWeight) >= 600);
  const wrap = (tag: string) => {
    const node = doc.createElement(tag);
    node.append(...inside);
    inside = [node];
  };
  if (!el.textContent?.trim()) return inside;
  if (own.fontStyle === "italic" && outer?.fontStyle !== "italic" && !el.querySelector("em, i")) wrap("em");
  if (heavy(own) && !heavy(outer) && !el.querySelector("strong, b")) wrap("strong");
  if (own.textDecorationLine?.includes("line-through")) wrap("del");
  return inside;
}

/** Prompts are plain text, where line breaks matter. */
function promptText(el: Element, doc: Document): Node[] {
  return (el.textContent ?? "").trim().split(/\n\s*\n/).filter(Boolean).map((block) => {
    const p = doc.createElement("p");
    block.split("\n").forEach((line, i) => {
      if (i) p.append(doc.createElement("br"));
      p.append(line);
    });
    return p;
  });
}

const page = () => [PAGE, TURN_PAGE].find((p) => document.querySelector(p.message)) ?? OLD_PAGE;

function roots(message: Element, kind: SectionRef["kind"]): Element[] {
  const selectors = page() === PAGE
    ? kind === "prompt" ? [PAGE.promptFiles, PAGE.prompt] : [PAGE.answerPictures, PAGE.answer]
    : [kind === "prompt" ? page().prompt : page().answer];
  const found = [...message.querySelectorAll(selectors.join(","))];
  return outermost(found);
}

const outermost = (found: Element[]) => found.filter((el) => !found.some((other) => other !== el && other.contains(el)));

/** The app can hold a second, unseen copy of the thread. Each turn counts once. */
function shellTurns(): Element[] {
  const turns = new Map<string, Element>();
  const seen = (el: Element) => !el.closest('[hidden], [aria-hidden="true"]') && (el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? true);
  for (const el of outermost([...document.querySelectorAll(SHELL.turn)])) {
    const key = el.getAttribute("data-turn-key")!;
    const first = turns.get(key);
    if (!first || (!seen(first) && seen(el))) turns.set(key, el);
  }
  return [...turns.values()];
}

function shellSections(): SectionRef[] {
  const turns = shellTurns();
  const blank = (element: Element): SectionRef => ({ id: "", kind: "content", element, parts: [], loaded: false, writing: false });
  // The app can leave an empty place where a turn belongs.
  const empty = [...document.querySelectorAll("[data-virtualized-turn]")].filter((el) => !el.querySelector(SHELL.turn) && !el.closest('[hidden], [aria-hidden="true"]') && el.getBoundingClientRect().height > 0);
  const places = [...turns, ...empty].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  return places.flatMap((turn) => {
    if (empty.includes(turn)) return [blank(turn)];
    const key = turn.getAttribute("data-turn-key")!;
    const prompts = outermost([...turn.querySelectorAll(SHELL.prompt)]);
    const visible = (el: Element) => {
      const hidden = el.closest(SHELL.unseen);
      return !hidden || !turn.contains(hidden);
    };
    const answers = outermost([...turn.querySelectorAll(SHELL.answer)])
      .filter((el) => visible(el) && !prompts.some((p) => p.contains(el) || el.contains(p)) && (el.textContent?.trim() || el.querySelector("img, [data-image-preview-tile]")));

    // A turn can hold more than one question, so follow the order on the page.
    const inOrder = [...prompts, ...answers].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const out: SectionRef[] = [];
    for (const el of inOrder) {
      const last = out.at(-1);
      if (prompts.includes(el)) out.push({ id: `${key}-you-${out.length}`, kind: "prompt", element: el, parts: promptParts(el), outline: [...promptParts(el), ...el.querySelectorAll(SHELL.bubble)], loaded: true, writing: false });
      else if (last?.kind === "answer") {
        last.parts.push(el);
        last.element = el;
      } else out.push({ id: `${key}-${out.length}`, kind: "answer", element: el, parts: [el], loaded: true, writing: false });
    }
    if (!out.length) return [blank(turn)];
    const last = out.at(-1);
    if (last?.kind === "answer" && turn === turns.at(-1)) {
      last.writing = !turn.matches(SHELL.finished) && !turn.querySelector(SHELL.finished) || last.parts.some((p) => p.querySelector('[aria-busy="true"]:not(button, a)'));
    }
    return out;
  });
}

/** Uploaded pictures first, then the text. */
function promptParts(unit: Element): Element[] {
  const text = outermost([...unit.querySelectorAll(SHELL.promptText)]);
  const pictures = [...unit.querySelectorAll("img")].filter((img) => !text.some((t) => t.contains(img)));
  const parts = [...pictures, ...text];
  return parts.length ? parts : [unit.querySelector(SHELL.bubble) ?? unit];
}

const isShell = () => !!document.querySelector(SHELL.turn);

export const chatgpt: SiteAdapter = {
  name: "ChatGPT",
  matches: (url) => url.hostname === "chatgpt.com",
  expectsSections: (url) => /\/(share|u?c)\/[\w-]+/.test(url.pathname),
  title: () => document.querySelector(SHELL.title)?.textContent?.trim().slice(0, 200) || document.title.replace(/\s*[|–-]\s*ChatGPT$/, "").replace(/^ChatGPT\s*[|–-]\s*/, "").trim() || "ChatGPT chat",

  view() {
    const scroller = document.querySelector(SHELL.scroller)?.getBoundingClientRect();
    if (!scroller?.height) return { top: 60, left: 0, right: document.documentElement.clientWidth, bottom: innerHeight };
    const header = document.querySelector(SHELL.header)?.getBoundingClientRect();
    const footer = document.querySelector(SHELL.footer)?.getBoundingClientRect();
    return {
      top: Math.max(0, scroller.top, header?.height ? header.bottom : 0),
      left: scroller.left,
      right: Math.min(scroller.right, document.documentElement.clientWidth),
      bottom: footer?.height ? Math.min(footer.top, scroller.bottom) : Math.min(scroller.bottom, innerHeight),
    };
  },

  scroller() {
    const known = document.querySelector(SHELL.scroller);
    if (known) return known;
    for (let el = document.querySelector(page().message)?.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    }
    return document.scrollingElement ?? document.documentElement;
  },

  listSections() {
    if (isShell()) return shellSections();
    const { message, role } = page();
    return [...document.querySelectorAll(message)].flatMap((element, i): SectionRef[] => {
      const who = element.getAttribute(role);
      if (who !== "user" && who !== "assistant") return [];
      const kind = who === "user" ? "prompt" : "answer";
      const areas = roots(element, kind);
      return [{
        id: element.id || element.getAttribute("data-message-id") || `message-${i}`,
        kind,
        element,
        parts: areas,
        loaded: areas.length > 0,
        writing: areas.some((a) => a.matches('[aria-busy="true"]') || !!a.querySelector('[aria-busy="true"]:not(button, a)')),
      }];
    });
  },

  codeGap(ref, codes) {
    for (const block of codeBlocks(ref)) {
      const code = codeOf(ref, block, codes);
      const editor = editorOf(block);
      if (!code.gap || !editor) continue;
      const zero = zeroOf(editor);
      return { block: editor, top: zero + code.gap.top, bottom: zero + code.gap.bottom, known: code.known };
    }
  },

  readSection(ref, codes = new Map()) {
    const { html, pictures } = clean(ref.parts, { rule: ruleFor(ref, codes), idPrefix: ref.id || ref.kind });
    return { section: { id: ref.id, kind: ref.kind, label: ref.kind === "prompt" ? "You" : "ChatGPT", html }, pictures };
  },
};
