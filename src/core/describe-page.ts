/** Attributes whose values are fixed words, never something a person wrote. */
const SAFE_NAMES = new Set(["role", "aria-busy", "aria-hidden", "hidden", "dir", "encoding", "data-message-role", "data-message-author-role", "data-turn", "data-testid", "data-test-id", "data-d-component"]);
/** For every other attribute, the value is shown only when it is one of these words. */
const SAFE_WORDS = new Set(["", "true", "false", "user", "assistant", "system", "tool", "inline", "block", "display", "complete", "completed", "done", "streaming", "in_progress", "idle", "loading", "loaded", "open", "closed", "image", "text", "code", "markdown", "message", "turn", "prompt", "response", "answer"]);
/** Labels that the website itself writes. Any other label is left out. */
const SAFE_LABELS = /^(you said:?|(chatgpt|claude|gemini) (said|responded):?|copy|copy (code|response|message|table)|edit( message)?|share|good response|bad response|read aloud|message actions|give (positive|negative) feedback|show thinking|stop response|more actions|conversation|download( image)?)$/i;

/** Where the chat is on ChatGPT's page, so the report does not spend itself on menus. */
const CONVERSATION = "[data-chatgpt-conversation-selection-target], [data-thread-find-target], [data-conversation-transcript]";
const MAX_LINES = 600;

/** The kinds of content that a reader has to know. */
const KINDS = ["pre, code-block", "table", ".katex, [data-math], math", "img", "blockquote", "ol, ul", "iframe, canvas"];

/** The messages that tell the most: the last question and answer, and the newest one with each kind of content. */
export function telling(messages: Element[]): Element[] {
  const chosen = new Set(messages.slice(-2));
  for (const kind of KINDS) {
    const message = messages.findLast((el) => el.querySelector(kind));
    if (message) chosen.add(message);
  }
  return messages.filter((el) => chosen.has(el));
}

/** The names that the website gives its own parts, for its tests. They lead to the title and the message box. */
function names(): string[] {
  const areas = [...document.querySelectorAll("main, header")];
  const count = new Map<string, number>();
  for (const el of new Set((areas.length ? areas : [document.body]).flatMap((area) => [area, ...area.querySelectorAll("[data-testid], [data-test-id]")]))) {
    const name = el.getAttribute("data-testid") ?? el.getAttribute("data-test-id");
    if (!name || !/^[\w/-]{1,60}$/.test(name)) continue;
    const plain = name.replace(/\d+/g, "N");
    count.set(plain, (count.get(plain) ?? 0) + 1);
  }
  return [...count].slice(0, 80).map(([name, times]) => `${name} ${times}`);
}

/**
 * An outline of the page for bug reports: tags, attribute names and class names.
 * It leaves out all text, addresses, ids, personal labels and file names.
 */
export function describePage(parts: Element[]): string {
  const start = document.querySelector(CONVERSATION) ?? document.querySelector("main") ?? document.body;
  const roots = parts.length ? parts : [start];
  const around: string[] = [];
  for (let el = roots[0]!.parentElement; el && el !== document.body && around.length < 10; el = el.parentElement) around.unshift(line(el) + (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY) ? " [scrolls]" : ""));

  let lines = roots.flatMap((el) => outline(el));
  if (lines.length > MAX_LINES) lines = [...lines.slice(0, MAX_LINES), `(${lines.length - MAX_LINES} more lines left out)`];
  const page = location.pathname.replace(/[^/]{16,}/g, "ID").replace(/^\/g\/[^/]+/, "/g/NAME");
  return [
    "ChatLeaf page details, version 4. Structure only, no chat text.",
    `Page: ${location.hostname}${/^\/(share|c|g|chat|app|gem|project)\//.test(page) ? page : "/other"}`,
    `Messages found: ${parts.length ? "yes" : "no"}`,
    "", "Named parts:", ...names(),
    "", "Around it:", ...around, "", "Inside:", ...lines,
  ].join("\n");
}

function outline(el: Element): string[] {
  if (/^(SCRIPT|STYLE|TEMPLATE|CHATLEAF-UI)$/i.test(el.tagName)) return [];
  const own = line(el);
  // Icons, and the drawn copy of an equation, are long and say nothing useful.
  if (/^svg$/i.test(el.tagName) || (el.getAttribute("aria-hidden") === "true" && el.children.length > 3)) return [own];

  let children = [...el.children].map(outline).filter((c) => c.length);
  // In a long chat, the last few messages are enough.
  const large = children.filter((c) => c.length > 15);
  if (large.length > 4) {
    const skip = new Set(large.slice(0, -4));
    children = children.map((c) => (skip.has(c) ? [`${c[0]} (a large part, left out)`] : c));
  }
  const seen = new Map<string, number>();
  const out = [own];
  for (const child of children) {
    const key = child.join("\n");
    const times = (seen.get(key) ?? 0) + 1;
    seen.set(key, times);
    if (times === 1) out.push(...child.map((l) => ` ${l}`));
  }
  const repeated = [...seen.values()].reduce((n, times) => n + times - 1, 0);
  if (repeated) out.push(` (${repeated} more the same as those above)`);
  return out;
}

function line(el: Element): string {
  const attributes = [...el.attributes].flatMap(({ name, value }) => {
    if (SAFE_NAMES.has(name)) return /^[\w/-]{0,60}$/.test(value) ? [`${name}="${value.replace(/\d+/g, "N")}"`] : [name];
    if (name === "aria-label") return [SAFE_LABELS.test(value.trim()) ? `aria-label="${value.trim()}"` : name];
    if (name === "src" || name === "href") return [`${name}=${/^(blob|data|https?|\/)/.exec(value)?.[0] ?? "other"}`];
    if (name === "id" || name === "alt") return [name];
    if (!name.startsWith("data-")) return [];
    // Some pages put an id into the attribute's name.
    const plain = name.replace(/[^-]*\d[^-]*/g, "N");
    return [SAFE_WORDS.has(value) ? `${plain}${value ? `="${value}"` : ""}` : `${plain}=?`];
  });
  const classes = [...el.classList].filter((c) => /^[a-z][a-z-]{3,30}$/i.test(c)).slice(0, 5).map((c) => `.${c}`).join("");
  const text = [...el.childNodes].some((c) => c.nodeType === Node.TEXT_NODE && c.textContent?.trim());
  const style = getComputedStyle(el);
  const look = text ? [Number(style.fontWeight) >= 600 || style.fontWeight === "bold" ? "bold" : "", style.fontStyle === "italic" ? "italic" : "", style.whiteSpace.startsWith("pre") ? "keeps line breaks" : ""].filter(Boolean) : [];
  return [el.tagName.toLowerCase() + classes, ...attributes, text ? `[text${look.length ? `: ${look.join(", ")}` : ""}]` : ""].filter(Boolean).join(" ");
}
