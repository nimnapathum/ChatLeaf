import { clean, type Rule } from "../core/cleaner";
import { inPageOrder, isPicture, outermost, picturesInButton, plainText, scrollerFrom, viewOf } from "./shared";
import type { SectionRef, SiteAdapter } from "./types";

/**
 * Everything ChatLeaf knows about Gemini's page is in this file.
 * Gemini names its parts with its own tags, such as <user-query>. Those are used first. Where only a class
 * tells parts apart, it is one that Gemini's authors named; the ones that Angular generates start with "ng-".
 *
 * Seen in a structure report of one chat (31 December 2026): turns, text, tables, links and the finished mark.
 * Not seen yet, taken from what other open source projects have written down: CODE, MATH and older messages.
 */
const TURN = ".conversation-container";
const PROMPT = "user-query";
const PROMPT_TEXT = ".query-text";
/** A public shared page may have only the second one. */
const RESPONSE = "model-response, response-container";
const ANSWER = "message-content .markdown";
const THOUGHTS = "model-thoughts, thinking-overlay";
/** Parts around the answer that are not the answer. */
const AROUND = `${THOUGHTS}, sources-list, message-actions, .response-container-header, .response-footer`;
/** Gemini leaves these out of its own copy: suggestions to go on, and the buttons under a table. */
const NOT_COPIED = ".hide-from-message-actions, .cdk-visually-hidden";
const CODE = "code-block";
const CODE_LABEL = ".code-block-decoration";
const MATH = "[data-math]";
const SCROLLER = 'infinite-scroller[data-test-id="chat-history-container"], infinite-scroller.chat-history';
const TITLES = '[data-test-id="conversation-title"], [data-test-id="conversation"].selected .conversation-title';

const rule: Rule = (el, tools) => {
  const { doc } = tools;
  if (el.matches(`${NOT_COPIED}, ${THOUGHTS}`)) return [];
  if (el.matches(PROMPT_TEXT)) return plainText(promptText(el), doc);
  if (el.matches(MATH)) {
    const tex = el.getAttribute("data-math")!.trim();
    if (!tex) return undefined;
    const span = doc.createElement("span");
    span.setAttribute("data-tex", tex);
    span.textContent = tex;
    if (el.matches("div, .math-block")) span.setAttribute("data-display", "");
    return [span];
  }
  if (el.matches(CODE)) return code(el, doc);
  if (el.tagName === "BUTTON") return picturesInButton(el, tools);
  if (el.tagName === "A") {
    // Some links go through Google first.
    const url = URL.parse(el.getAttribute("href") ?? "", el.baseURI);
    const target = url && /^(www\.)?google\.com$/.test(url.hostname) && url.pathname === "/url" ? url.searchParams.get("q") ?? url.searchParams.get("url") : null;
    if (!target || !/^https?:/.test(target)) return undefined;
    const a = doc.createElement("a");
    a.href = target;
    a.append(...tools.children(el));
    return a.textContent?.trim() ? [a] : [];
  }
  return undefined;
};

/** One element for each line. An empty line parts two paragraphs. */
function promptText(el: Element): string {
  const lines = [...el.querySelectorAll(".query-text-line")];
  if (lines.length) return lines.map((l) => l.textContent?.trim() ?? "").join("\n");
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll(NOT_COPIED).forEach((hidden) => hidden.remove());
  return copy.textContent ?? "";
}

function code(el: Element, doc: Document): Node[] | undefined {
  const source = el.querySelector("pre code") ?? el.querySelector("pre, code");
  if (!source) return undefined; // built in another way: keep its text
  const pre = doc.createElement("pre");
  const out = doc.createElement("code");
  out.textContent = (source.textContent ?? "").replace(/^\n+|\s+$/g, "");
  const label = el.querySelector(`${CODE_LABEL} span`) ?? el.querySelector(CODE_LABEL);
  const language = /(?:^|\s)language-([\w+#.-]+)/.exec(source.className)?.[1] ?? label?.textContent?.trim().toLowerCase() ?? "";
  if (/^[\w+#.-]+$/.test(language) && !["text", "plaintext", "code"].includes(language)) out.setAttribute("data-language", language);
  pre.append(out);
  return out.textContent ? [pre] : [];
}

/** The answer, and pictures beside it. */
function answerParts(response: Element): Element[] {
  const texts = [...response.querySelectorAll(ANSWER)].filter((el) => !el.closest(THOUGHTS));
  const pictures = [...response.querySelectorAll("img")].filter((img) => !img.closest(AROUND) && !texts.some((t) => t.contains(img)) && isPicture(img));
  return inPageOrder(outermost([...texts, ...pictures]));
}

function promptParts(prompt: Element): Element[] {
  const text = outermost([...prompt.querySelectorAll(PROMPT_TEXT)]);
  const pictures = [...prompt.querySelectorAll("img")].filter((img) => !text.some((t) => t.contains(img)) && isPicture(img));
  return [...pictures, ...text];
}

const messages = () => inPageOrder(outermost([...document.querySelectorAll(`${PROMPT}, ${RESPONSE}`)]));
const cleanTitle = (title: string) => title.replace(/^(Google )?Gemini\s*[|–-]\s*/i, "").replace(/\s*[|–-]\s*(Google )?Gemini$/i, "").replace(/^(Google )?Gemini$/i, "").trim();

export const gemini: SiteAdapter = {
  name: "Gemini",
  matches: (url) => url.hostname === "gemini.google.com",
  expectsSections: (url) => /^(\/u\/\d+)?\/(app|share|gem\/[\w-]+)\/[\w-]+/.test(url.pathname),
  olderWait: 6000, // they come from Google's server

  title() {
    const shown = [...document.querySelectorAll(TITLES)].map((el) => el.textContent?.trim()).find(Boolean);
    const question = document.querySelector(PROMPT_TEXT);
    const first = question ? promptText(question).trim().split("\n")[0]! : "";
    return (shown || cleanTitle(document.title) || (first.length > 80 ? `${first.slice(0, 79).replace(/\s+\S*$/, "")}…` : first) || "Gemini chat").slice(0, 200);
  },

  view: () => viewOf(gemini.scroller(), "rich-textarea, [contenteditable='true'][role='textbox']"),
  scroller: () => scrollerFrom(document.querySelector(SCROLLER), messages()[0]),

  listSections() {
    const all = messages();
    return all.map((element, i): SectionRef => {
      const prompt = element.matches(PROMPT);
      const parts = prompt ? promptParts(element) : answerParts(element);
      const turn = element.closest(TURN)?.id || element.querySelector("message-content")?.id;
      const footer = element.querySelector(".response-footer");
      const writing = !prompt && element === all.at(-1) && (parts.some((p) => p.matches('[aria-busy="true"]')) || (footer ? !footer.matches(".complete") : !parts.length));
      return { id: turn ? `${turn}-${prompt ? "you" : "answer"}` : `message-${i}`, kind: prompt ? "prompt" : "answer", element, parts, loaded: parts.length > 0, writing };
    });
  },

  codeGap: () => undefined, // Gemini keeps all lines of a code block on the page

  readSection(ref) {
    const { html, pictures } = clean(ref.parts, { rule, idPrefix: ref.id });
    return { section: { id: ref.id, kind: ref.kind, label: ref.kind === "prompt" ? "You" : "Gemini", html }, pictures };
  },
};
