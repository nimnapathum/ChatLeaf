import "katex/dist/katex.min.css";
import type { PreviewDoc } from "../../src/core/handover";
import { BinderPage } from "../../src/preview/binder-page";
import { compose, day, sources } from "../../src/preview/bound";
import { contents, numberContents, questionsIn } from "../../src/preview/contents";
import { Editor } from "../../src/preview/editor";
import { Edits } from "../../src/preview/edits";
import { applyLook, letterhead, readLook, smallLogo, USUAL, type Look } from "../../src/preview/look";
import { fillPages } from "../../src/preview/paginate";
import { markMissing, render, restyle, type Style } from "../../src/preview/render";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const params = new URLSearchParams(location.search);
const tabId = Number(params.get("tab"));
const key = params.get("key") ?? "";
/** The binder uses this page too: many parts, kept in the browser, instead of one document from one tab. */
const bound = params.has("binder");

const title = find<HTMLInputElement>("#title");
const showDate = find<HTMLInputElement>("#show-date");
const showLink = find<HTMLInputElement>("#show-link");
const showContents = find<HTMLInputElement>("#show-contents");
const showSources = find<HTMLInputElement>("#show-sources");
const newPages = find<HTMLInputElement>("#new-pages");
const sheets = find("#sheets");
const WIDTH = { A4: 794, Letter: 816 };
type Size = keyof typeof WIDTH;

let doc: PreviewDoc;
/** The finished blocks, with what someone changed in them. Each layout works on a copy. */
let edits: Edits | undefined;
let editor: Editor | undefined;
/** The document as it was last given to the print window. */
let printed: HTMLElement[] | undefined;
/** What someone chose for the contents. Until then, the number of questions decides. */
let wantsContents: boolean | undefined;
let look: Look = USUAL;

const isPage = () => !bound && doc.sections.every((s) => s.kind === "content");
const ask = <T>(message: object): Promise<T | undefined> => browser.tabs.sendMessage(tabId, message).catch(() => undefined);

const binder = bound ? new BinderPage({
  list: find("#part-list"), title: () => title.value.trim(), edits: () => edits, ready, say,
  change(act) {
    editor!.finish();
    act();
    draw();
  },
  show: (block) => (sheets.querySelector(`[data-block="${edits!.blocks.indexOf(block)}"]`) ?? sheets.querySelector(`[data-block="${edits!.blocks.indexOf(block) + 1}"]`))?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }),
  trouble: (on) => (find("#not-kept").hidden = !on),
}) : undefined;

function say(words: string) {
  find(bound ? "#parts-says" : "#edit-says").textContent = words;
}

async function start() {
  if (binder) return startBinder(binder);
  const reply = await ask<PreviewDoc>({ type: "document", key });
  if (!reply) return fail("This preview is no longer available", "The page it came from was closed or reloaded. Go back to it, press Save again, then Preview PDF.");
  doc = reply;
  title.value = doc.title;
  if (isPage()) {
    document.body.classList.add("of-page");
    find("#link-label").textContent = "Link to the page";
    find("#edit-about").textContent = "Only this PDF changes. The page stays as it is.";
    find("#name-chat").textContent = "Plain";
    find("#about-chat").textContent = "Simple and compact";
  }
  useLastChoices();
  look = readLook(localStorage.getItem("look"));
  showLook();

  const pictures = new Map(Object.entries(doc.linked));
  for (const id of doc.pictures) {
    const data = await ask<string>({ type: "picture", key, id });
    if (data) pictures.set(id, data);
  }
  await begin(render(doc.sections, (id) => pictures.get(id)));
}

async function startBinder(binder: BinderPage) {
  document.title = "Binder";
  if (!(await BinderPage.alone())) {
    BinderPage.showOther();
    return fail("Your binder is open in another tab", "ChatLeaf has brought that tab to the front. You can close this one.");
  }
  document.body.classList.add("of-binder");
  find("#name-chat").textContent = "Plain";
  find("#about-chat").textContent = "Simple and compact";
  find("#link-label").textContent = "Where each part comes from";
  find("#shows-legend").textContent = "Show";
  find("#edit-about").textContent = "Only the binder changes. The chats and pages stay as they are.";
  find("#parts").hidden = find("#sources-choice").hidden = find("#pages-choice").hidden = false;
  find("#parts .steps-place").append(find(".steps"));
  const { blocks, title: name } = await binder.load();
  doc = { title: name, sourceName: "", sourceUrl: "", exportedAt: new Date().toISOString(), sections: [], linked: {}, pictures: [] };
  title.value = name || "My binder";
  useLastChoices();
  look = readLook(localStorage.getItem("look"));
  showLook();
  await begin(blocks);
}

/** Measures the blocks, then shows them as pages. */
async function begin(blocks: HTMLElement[]) {
  blocks = await ready(blocks);
  await document.fonts.ready;
  if (look.logo) await find<HTMLImageElement>("#logo-now").decode().catch(() => {});
  edits = new Edits(blocks);
  printed = edits.blocks;
  editor = new Editor({
    desk: find("#desk"), sheets, tools: find("#tools"), edits, draw, say, always: bound,
    title: () => title.focus(),
    show: ({ undo, redo, whole }) => {
      find<HTMLButtonElement>("#undo").disabled = !undo;
      find<HTMLButtonElement>("#redo").disabled = !redo;
      find<HTMLButtonElement>("#remove-whole").disabled = !whole;
      find("#remove-whole").textContent = whole ? `Remove the whole ${whole}` : "Remove a whole table or list";
    },
  });
  showContents.checked = wantsContents ?? (bound || questionsIn(edits.blocks).length >= 3);
  binder?.begin();
  draw();
  find<HTMLButtonElement>("#edit").disabled = false;
}

/** Everything must have its final size before the pages are measured. */
async function ready(blocks: HTMLElement[]): Promise<HTMLElement[]> {
  const place = document.createElement("div");
  place.className = "measuring";
  place.append(...blocks);
  find("#desk").append(place);
  await Promise.all([...place.querySelectorAll("img")].map(settle));
  place.remove();
  return [...place.children] as HTMLElement[];
}

/** Gives a picture a fixed size, so that a copy of it takes the same room before it is drawn. */
async function settle(img: HTMLImageElement) {
  const loaded = await Promise.race([img.decode().then(() => true, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), 15_000))]);
  // Some drawings have no size of their own.
  const width = img.naturalWidth || (loaded ? 640 : 0);
  const height = img.naturalHeight || (loaded ? 400 : 0);
  if (!width || !height) return markMissing(img);
  img.style.aspectRatio = `${width} / ${height}`;
  img.style.width = `${Math.round(Math.min(width, (620 * width) / height))}px`;
}

function newSheet(size: Size): HTMLElement {
  const sheet = document.createElement("section");
  sheet.className = "sheet";
  sheet.dataset.size = size;
  applyLook(sheet, look);
  const flow = document.createElement("div");
  flow.className = "flow";
  const footer = document.createElement("footer");
  footer.append(document.createElement("span"), document.createElement("span"));
  sheet.append(flow, footer);
  sheets.append(sheet);
  return flow;
}

function heading(): HTMLElement {
  const head = document.createElement("header");
  head.className = "doc-head";
  const h1 = document.createElement("h1");
  h1.textContent = title.value.trim() || "Untitled";
  h1.classList.toggle("long", h1.textContent.length > 60);
  const own = letterhead(look);
  if (own) head.append(own);
  head.append(h1);
  if (showDate.checked) {
    const p = document.createElement("p");
    p.textContent = `Saved on ${day(doc.exportedAt)}`;
    head.append(p);
  }
  if (showLink.checked && !bound) {
    const p = document.createElement("p");
    const a = document.createElement("a");
    a.href = doc.sourceUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = doc.sourceUrl.replace(/^https:\/\//, "");
    p.append(a);
    head.append(p);
  }
  return head;
}

const picked = () => ({
  size: find<HTMLInputElement>("[name=size]:checked").value as Size,
  style: find<HTMLInputElement>("[name=style]:checked").value as Style,
});

function draw() {
  const goOn = editor!.pause();
  const { blocks } = edits!;
  const { size, style } = picked();
  const scrolled = find("#desk").scrollTop;
  find("#page-rule").textContent = `@page { size: ${size}; margin: 0; }`;
  sheets.className = `as-${style}`;
  sheets.style.zoom = "1";
  sheets.replaceChildren();
  const body = restyle(blocks.map((b, i) => {
    const copy = b.cloneNode(true) as HTMLElement;
    copy.dataset.block = String(i);
    return copy;
  }), style);
  // One's own text in a binder stands under the title. The rest is in parts.
  const { own, parts } = binder ? compose(body, binder.parts, showLink.checked) : { own: [], parts: [body] };
  if (binder && showSources.checked) {
    const last = sources(blocks, binder.parts);
    if (last.length) parts.push(last);
  }
  const entries = binder ? parts.flat().filter((b) => b.matches(".part-head")) : style === "report" ? questionsIn(body) : [];
  const canList = entries.length > 1;
  find("#contents-choice").hidden = !canList;
  const first = [heading(), ...own];
  // After the contents comes a new page, so the length of the contents and the page numbers do not affect each other.
  const runs = canList && showContents.checked ? [[...first, ...contents(entries)], ...(newPages.checked && bound ? parts : [parts.flat()])]
    : newPages.checked && bound && parts.length ? [[...first, ...parts[0]!], ...parts.slice(1)] : [[...first, ...parts.flat()]];
  if (blocks.length) for (const run of runs) fillPages(run, () => newSheet(size));
  find("#empty").hidden = !!blocks.length;
  find<HTMLButtonElement>("#print").disabled = find<HTMLButtonElement>("#edit").disabled = !blocks.length;

  const name = title.value.trim() || "Untitled";
  const pages = [...sheets.querySelectorAll<HTMLElement>(".sheet")];
  pages.forEach((sheet, i) => {
    const [left, right] = sheet.querySelectorAll("footer span");
    left!.textContent = i ? name : "";
    right!.textContent = `${i + 1} of ${pages.length}`;
    sheet.setAttribute("aria-label", `Page ${i + 1} of ${pages.length}`);
  });
  numberContents(pages);
  document.title = name; // the print window suggests this as the file name
  find("#count").textContent = !pages.length ? "No pages yet" : pages.length === 1 ? "1 page" : `${pages.length} pages`;
  const missing = blocks.reduce((sum, b) => sum + Number(b.matches(".missing")) + b.querySelectorAll(".missing").length, 0);
  find("#notice").textContent = `${missing} picture${missing === 1 ? " is" : "s are"} missing. The document marks where.`;
  find("#notice").hidden = !missing;
  fit();
  find("#desk").scrollTop = scrolled;
  goOn();
  binder?.update();
}

/** Shows whole sheets when the window is narrow. Printing ignores this. */
function fit() {
  const sheet = sheets.querySelector<HTMLElement>(".sheet");
  if (!sheet) return;
  const desk = find("#desk");
  const room = desk.clientWidth - parseFloat(getComputedStyle(desk).paddingLeft) * 2;
  sheets.style.zoom = String(Math.min(1, room / WIDTH[sheet.dataset.size as Size]));
  editor?.place();
}

function fail(heading: string, text: string) {
  find("#problem h2").textContent = heading;
  find("#problem p").textContent = text;
  find("#problem").hidden = false;
  find("aside").hidden = true;
  document.body.style.gridTemplateColumns = "1fr";
}

/** A binder is read in another way than an answer, so it has its own choices. */
const CHOICES = bound ? "binder-choices" : "choices";
function useLastChoices() {
  let last: { size?: Size; style?: Style; date?: boolean; link?: boolean; contents?: boolean; sources?: boolean; pages?: boolean } = {};
  try {
    last = JSON.parse(localStorage.getItem(CHOICES) ?? "{}");
  } catch { /* Start with the usual choices. */ }
  // Many people outside America use their browser in US English, so the time zone is the better guide.
  const usual: Size = /^America\//.test(Intl.DateTimeFormat().resolvedOptions().timeZone) ? "Letter" : "A4";
  const size = last.size && last.size in WIDTH ? last.size : usual;
  find<HTMLInputElement>(`[name=size][value=${size}]`).checked = true;
  find<HTMLInputElement>(`[name=style][value=${(last.style ?? (bound ? "report" : "chat")) === "report" ? "report" : "chat"}]`).checked = true;
  showDate.checked = last.date ?? true;
  showLink.checked = last.link ?? true;
  wantsContents = last.contents;
  showSources.checked = last.sources ?? true;
  newPages.checked = last.pages ?? false;
}

const own = find<HTMLInputElement>("#look-own");
const chosen = (name: string) => find<HTMLInputElement>(`[name=${name}]:checked`).value;

/** Sets the controls to the look. */
function showLook() {
  find<HTMLSelectElement>("#look-font").value = look.font;
  find<HTMLInputElement>(`[name=look-text][value="${look.text}"]`).checked = true;
  find<HTMLInputElement>(`[name=look-margins][value="${look.margins}"]`).checked = true;
  const listed = document.querySelector<HTMLInputElement>(`[name=look-colour][value="${look.colour}"]`);
  if (!listed) own.value = look.colour;
  (listed ?? find<HTMLInputElement>("[name=look-colour][value=own]")).checked = true;
  find<HTMLInputElement>("#look-name").value = look.name;
  showLogo();
  if (JSON.stringify(look) !== JSON.stringify(USUAL)) find<HTMLDetailsElement>("#look").open = true;
}

function showLogo() {
  const now = find<HTMLImageElement>("#logo-now");
  now.hidden = find("#logo-off").hidden = !look.logo;
  if (look.logo) now.src = look.logo;
  else now.removeAttribute("src");
}

function keepLook() {
  try {
    localStorage.setItem("look", JSON.stringify(look));
    return true;
  } catch {
    return false; // no room left: it still counts for this document
  }
}

find("#look").addEventListener("input", (e) => {
  if (e.target === own) find<HTMLInputElement>("[name=look-colour][value=own]").checked = true;
  if ((e.target as Element).id === "look-logo") return;
  const colour = chosen("look-colour");
  look = {
    ...look, font: find<HTMLSelectElement>("#look-font").value, text: Number(chosen("look-text")), margins: chosen("look-margins") as Look["margins"],
    colour: colour === "own" ? own.value : colour, name: find<HTMLInputElement>("#look-name").value,
  };
  keepLook();
});
find("#look-logo").addEventListener("change", async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    look = { ...look, logo: await smallLogo(file) };
    showLogo();
    await find<HTMLImageElement>("#logo-now").decode();
    find("#logo-says").textContent = keepLook() ? "It stays in this browser" : "It is too large to remember, so add it again next time";
    if (edits) draw();
  } catch {
    find("#logo-says").textContent = "This picture could not be opened. Try a PNG or JPEG file.";
  }
  input.value = "";
});
find("#logo-off").addEventListener("click", () => {
  look = { ...look, logo: "" };
  keepLook();
  showLogo();
  find("#look-logo").focus();
  if (edits) draw();
});
find("#look-reset").addEventListener("click", () => {
  look = USUAL;
  keepLook();
  showLook();
  if (edits) draw();
});

const editing = (on: boolean) => {
  editor!.turn(on);
  find("#edit").hidden = on;
  find("#editing").hidden = !on;
  find("#edit-says").textContent = "";
  find(on ? "#edit-done" : "#edit").focus();
};
find("#edit").addEventListener("click", () => editing(true));
find("#edit-done").addEventListener("click", () => editing(false));
find("#undo").addEventListener("click", () => editor!.travel("undo"));
find("#redo").addEventListener("click", () => editor!.travel("redo"));
find("#add-first").addEventListener("click", () => editor!.addFirst());
find("#remove-whole").addEventListener("click", () => editor!.remove(true));
find("#empty-binder").addEventListener("click", () => {
  binder!.empty();
  find("#part-list").focus();
});
if (binder) {
  let typing = 0;
  sheets.addEventListener("input", () => {
    clearTimeout(typing);
    typing = window.setTimeout(() => { editor!.store(); binder.update(); }, 800);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden && editor) { editor.store(); binder.update(); binder.keep(); } });
}
// Without the binder, the changes live only in this tab, so closing it by accident would lose them.
addEventListener("beforeunload", (e) => {
  if (!edits) return;
  if (binder) {
    editor!.store();
    binder.update();
    binder.keep();
  }
  if (binder ? binder.pending : edits.blocks !== printed) e.preventDefault();
});

let waiting = 0;
document.querySelector("aside")!.addEventListener("input", (e) => {
  if (!edits) return;
  if (e.target === showContents) wantsContents = showContents.checked;
  clearTimeout(waiting);
  waiting = window.setTimeout(draw, (e.target as HTMLElement).matches("[type=text], [type=color]") ? 200 : 0);
  localStorage.setItem(CHOICES, JSON.stringify({ ...picked(), date: showDate.checked, link: showLink.checked, contents: wantsContents, ...(bound && { sources: showSources.checked, pages: newPages.checked }) }));
});
// Goes to the question without changing the address, which the page needs to find its document again.
sheets.addEventListener("click", (e) => {
  const link = (e.target as Element).closest<HTMLAnchorElement>(".contents a");
  if (!link) return;
  e.preventDefault();
  const question = sheets.querySelector<HTMLElement>(link.getAttribute("href")!);
  question?.scrollIntoView({ block: "start" });
  question?.setAttribute("tabindex", "-1");
  question?.focus({ preventScroll: true });
});
addEventListener("resize", fit);
/** Also for people who print with the keyboard. */
addEventListener("beforeprint", () => {
  if (!edits) return;
  clearTimeout(waiting);
  editor!.finish();
  draw();
  printed = edits.blocks;
});
find("#print").addEventListener("click", () => {
  editor!.finish();
  print();
});
// Each browser has its own words for this in its print window.
if (import.meta.env.FIREFOX) find("#way").textContent = "Save to PDF";
start().catch((error) => {
  console.error("ChatLeaf:", error);
  if (bound) return fail("ChatLeaf could not open your binder", "Your parts were not changed. Reload this tab. If that does not help, close the browser and open it again.");
  fail("ChatLeaf could not prepare this preview", "Go back to the page it came from and press Preview PDF again. Save Markdown still works.");
});
