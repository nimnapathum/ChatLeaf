/** Longest entry, in letters. That is about two lines. */
const LONGEST = 120;

export const questionsIn = (blocks: HTMLElement[]) => blocks.filter((b) => b.matches(".question"));

/** A list of the questions, or of the parts of a binder. The page numbers are filled in later, when the pages exist. */
export function contents(entries: HTMLElement[]): HTMLElement[] {
  const title = document.createElement("h2");
  title.className = "contents-title";
  title.textContent = "Contents";
  const list = document.createElement("ul");
  list.className = "contents";
  entries.forEach((question, i) => {
    question.id = `question-${i + 1}`;
    const link = document.createElement("a");
    link.href = `#${question.id}`;
    const [entry, dots, page] = ["entry", "dots", "page"].map((name) => Object.assign(document.createElement("span"), { className: name }));
    const name = entryFor(question);
    // Two parts can have one title, such as the same question to two assistants.
    const twin = question.dataset.source && entries.some((e) => e !== question && e.matches(".part-head") && entryFor(e) === name);
    entry!.textContent = twin ? `${name}, ${question.dataset.source}` : name;
    link.append(entry!, dots!, page!);
    const item = document.createElement("li");
    item.append(link);
    list.append(item);
  });
  return [title, list];
}

/** Writes the number of the page where each question starts. It has room already, so nothing moves. */
export function numberContents(sheets: HTMLElement[]) {
  const pages = new Map<string, number>(sheets.flatMap((sheet, i) => [...sheet.querySelectorAll(".question[id], .part-head[id]")].map((q) => [`#${q.id}`, i + 1] as const)));
  for (const link of sheets.flatMap((s) => [...s.querySelectorAll(".contents a")])) {
    const page = pages.get(link.getAttribute("href")!);
    link.querySelector(".page")!.textContent = String(page ?? "");
    link.setAttribute("aria-label", `${link.querySelector(".entry")!.textContent}, page ${page}`);
  }
}

function entryFor(question: HTMLElement): string {
  const copy = question.cloneNode(true) as HTMLElement;
  if (copy.matches(".part-head")) return copy.querySelector("h2")!.textContent!;
  copy.querySelectorAll(".missing").forEach((el) => el.remove());
  copy.querySelectorAll("[role=math]").forEach((el) => el.replaceWith(el.getAttribute("aria-label") ?? ""));
  copy.querySelectorAll("br, p, li, .line, pre, h1, h2, h3, h4, h5, h6, td, th").forEach((el) => el.after(" "));
  const text = (copy.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "Question with a picture";
  if (text.length <= LONGEST) return text;
  const start = text.slice(0, LONGEST);
  const space = start.lastIndexOf(" ");
  return `${(space > LONGEST / 2 ? start.slice(0, space) : start).replace(/[\s,;:.–—-]+$/, "")}…`;
}
