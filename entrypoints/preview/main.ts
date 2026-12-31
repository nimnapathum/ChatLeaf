import "katex/dist/katex.min.css";
import type { PreviewDoc } from "../../src/core/handover";
import { contents, numberContents, questionsIn } from "../../src/preview/contents";
import { fillPages } from "../../src/preview/paginate";
import { markMissing, render, restyle, type Style } from "../../src/preview/render";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const params = new URLSearchParams(location.search);
const tabId = Number(params.get("tab"));
const key = params.get("key") ?? "";

const title = find<HTMLInputElement>("#title");
const showDate = find<HTMLInputElement>("#show-date");
const showLink = find<HTMLInputElement>("#show-link");
const showContents = find<HTMLInputElement>("#show-contents");
const sheets = find("#sheets");
const WIDTH = { A4: 794, Letter: 816 };
type Size = keyof typeof WIDTH;

let doc: PreviewDoc;
/** The finished blocks. Each layout works on a copy. */
let blocks: HTMLElement[] = [];
/** What someone chose for the contents. Until then, the number of questions decides. */
let wantsContents: boolean | undefined;

const ask = <T>(message: object): Promise<T | undefined> => browser.tabs.sendMessage(tabId, message).catch(() => undefined);

async function start() {
  const reply = await ask<PreviewDoc>({ type: "document", key });
  if (!reply) return fail("This preview is no longer available", "The chat it came from was closed or reloaded. Go back to the chat, press Save beside an answer, then Preview PDF.");
  doc = reply;
  title.value = doc.title;
  useLastChoices();

  const pictures = new Map(Object.entries(doc.linked));
  for (const id of doc.pictures) {
    const data = await ask<string>({ type: "picture", key, id });
    if (data) pictures.set(id, data);
  }
  blocks = render(doc.sections, (id) => pictures.get(id));

  // Everything must have its final size before it is measured.
  sheets.className = "measuring";
  const trial = newSheet("A4");
  trial.append(...blocks);
  await Promise.all([...trial.querySelectorAll("img")].map(settle));
  await document.fonts.ready;
  const missing = trial.querySelectorAll(".missing").length;
  if (missing) {
    find("#notice").textContent = `${missing} picture${missing === 1 ? " is" : "s are"} missing. The document marks where.`;
    find("#notice").hidden = false;
  }
  blocks = [...trial.children] as HTMLElement[];
  showContents.checked = wantsContents ?? questionsIn(blocks).length >= 3;
  draw();
  find<HTMLButtonElement>("#print").disabled = false;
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
  head.append(h1);
  if (showDate.checked) {
    const p = document.createElement("p");
    p.textContent = `Saved on ${new Date(doc.exportedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`;
    head.append(p);
  }
  if (showLink.checked) {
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
  const { size, style } = picked();
  const scrolled = find("#desk").scrollTop;
  find("#page-rule").textContent = `@page { size: ${size}; margin: 0; }`;
  sheets.className = `as-${style}`;
  sheets.style.zoom = "1";
  sheets.replaceChildren();
  const body = restyle(blocks.map((b) => b.cloneNode(true) as HTMLElement), style);
  const canList = style === "report" && questionsIn(blocks).length > 1;
  find("#contents-choice").hidden = !canList;
  if (canList && showContents.checked) {
    // The questions start on a new page, so the length of the contents and the page numbers do not affect each other.
    fillPages([heading(), ...contents(body)], () => newSheet(size));
    fillPages(body, () => newSheet(size));
  } else fillPages([heading(), ...body], () => newSheet(size));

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
  find("#count").textContent = pages.length === 1 ? "1 page" : `${pages.length} pages`;
  fit();
  find("#desk").scrollTop = scrolled;
}

/** Shows whole sheets when the window is narrow. Printing ignores this. */
function fit() {
  const sheet = sheets.querySelector<HTMLElement>(".sheet");
  if (!sheet) return;
  const desk = find("#desk");
  const room = desk.clientWidth - parseFloat(getComputedStyle(desk).paddingLeft) * 2;
  sheets.style.zoom = String(Math.min(1, room / WIDTH[sheet.dataset.size as Size]));
}

function fail(heading: string, text: string) {
  find("#problem h2").textContent = heading;
  find("#problem p").textContent = text;
  find("#problem").hidden = false;
  find("aside").hidden = true;
  document.body.style.gridTemplateColumns = "1fr";
}

function useLastChoices() {
  let last: { size?: Size; style?: Style; date?: boolean; link?: boolean; contents?: boolean } = {};
  try {
    last = JSON.parse(localStorage.getItem("choices") ?? "{}");
  } catch { /* Start with the usual choices. */ }
  // Many people outside America use their browser in US English, so the time zone is the better guide.
  const usual: Size = /^America\//.test(Intl.DateTimeFormat().resolvedOptions().timeZone) ? "Letter" : "A4";
  const size = last.size && last.size in WIDTH ? last.size : usual;
  find<HTMLInputElement>(`[name=size][value=${size}]`).checked = true;
  find<HTMLInputElement>(`[name=style][value=${last.style === "report" ? "report" : "chat"}]`).checked = true;
  showDate.checked = last.date ?? true;
  showLink.checked = last.link ?? true;
  wantsContents = last.contents;
}

let waiting = 0;
document.querySelector("aside")!.addEventListener("input", (e) => {
  if (!blocks.length) return;
  if (e.target === showContents) wantsContents = showContents.checked;
  clearTimeout(waiting);
  waiting = window.setTimeout(draw, e.target === title ? 200 : 0);
  localStorage.setItem("choices", JSON.stringify({ ...picked(), date: showDate.checked, link: showLink.checked, contents: wantsContents }));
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
find("#print").addEventListener("click", () => {
  clearTimeout(waiting);
  draw();
  print();
});
start().catch((error) => {
  console.error("ChatLeaf:", error);
  fail("ChatLeaf could not prepare this preview", "Go back to the chat and press Preview PDF again. Save Markdown still works.");
});
