import type { SectionRef, SiteAdapter } from "../adapters/types";
import type { ExportDoc } from "../core/export-doc";
import { toMarkdown } from "../core/markdown";
import { describePage } from "../core/describe-page";
import { loadCode } from "../core/load-code";
import type { Codes } from "../core/long-code";
import { bookmark } from "../core/scrolling";
import { collectPictures, fileName } from "../core/pictures";
import { download, markdownFile } from "../core/save";
import { Chooser } from "./choose";
import { Panel, type Box, type Draft } from "./panel";
import { boxOf, join, plural } from "./shared";

export type AnswerSummary = { index: number; question: string; start: string };
export type Status = { state: "ready" | "nothing" | "unreadable" | "elsewhere"; title: string; answers: AnswerSummary[]; details: string };

/** Shows Save beside the answer you point at, and saves that answer with your question. */
export function startSaveOne(site: SiteAdapter, openPreview: (doc: ExportDoc) => Promise<void>): { status: () => Status; openAnswer: (index: number) => void; choose: () => void } {
  let current: SectionRef | undefined;
  let withQuestion = true;
  /** The long code of one answer, collected while it is being saved. */
  let codes: { id: string; map: Codes } = { id: "", map: new Map() };
  let filling: AbortController | undefined;
  let pointer = { x: -1, y: -1 };
  let waiting = false;
  /** Set by the shortcut and the toolbar: the button stays with its answer until the mouse moves. */
  let held = false;
  let visit = { href: location.href, since: Date.now(), told: false };
  let recent: { at: number; list: SectionRef[] } = { at: 0, list: [] };

  const panel = new Panel({
    open: () => current && openCard(current),
    choose: () => chooser.start(current, withQuestion),
    preview: async () => { if (current) await preview(current); },
    save: async () => { if (current) await save(current); },
    copy: async () => { if (current) await copy(current); },
    includeQuestion: (on) => {
      withQuestion = on;
      if (current) openCard(current);
    },
  });

  const chooser = new Chooser(site, panel, openPreview);

  const isAnswer = (s: SectionRef) => s.kind !== "prompt" && s.loaded && !s.writing;
  const answers = () => site.listSections().filter(isAnswer);
  const gone = (ref: SectionRef) => !ref.parts.some((p) => p.isConnected);

  function refresh() {
    waiting = false;
    if (chooser.active) return;
    if (!panel.cardIsOpen && !filling) codes = { id: "", map: new Map() };
    const view = site.view();
    panel.messagesIn(view);
    if (current && !gone(current) && (panel.cardIsOpen || (held && panel.hasFocus))) return showAt(current, view);
    // Reading the page on every mouse move would be wasteful.
    if (Date.now() - recent.at > 200) recent = { at: Date.now(), list: answers() };
    const { x, y } = pointer;
    current = y < view.top || y > view.bottom ? undefined : recent.list.find((ref) => {
      const box = boxOf(ref.parts);
      return y >= box.top - 12 && y <= box.bottom + 4 && x >= box.left - 60 && x <= Math.max(box.right + 140, view.right);
    });
    if (current) showAt(current, view);
    else panel.hide();
  }

  function showAt(ref: SectionRef, view: Box) {
    const answer = boxOf(ref.parts);
    const question = panel.cardIsOpen && withQuestion ? questionOf(ref) : undefined;
    panel.showAt(answer, question?.loaded ? boxOf([...(question.outline ?? question.parts), ...ref.parts]) : answer, view, ref.parts.at(-1)!);
  }

  const schedule = () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(refresh);
  };

  document.addEventListener("pointermove", (e) => {
    if (e.composedPath().includes(panel.host)) return; // on our own button, which stays where it is
    pointer = { x: e.clientX, y: e.clientY };
    held = false;
    schedule();
    speakUpIfUnreadable();
  }, { passive: true });
  document.addEventListener("scroll", schedule, { passive: true, capture: true });
  addEventListener("resize", schedule);
  for (const type of ["wheel", "touchmove"]) document.addEventListener(type, (e) => filling && e.cancelable && e.preventDefault(), { passive: false, capture: true });

  document.addEventListener("keydown", (e) => {
    if (!(e.altKey && e.shiftKey && e.code === "KeyS")) return;
    e.preventDefault();
    e.stopPropagation();
    if (chooser.active) return chooser.focus();
    const view = site.view();
    const middle = (view.top + view.bottom) / 2;
    const distance = (ref: SectionRef) => {
      const box = boxOf(ref.parts);
      return box.top <= middle && box.bottom >= middle ? 0 : Math.min(Math.abs(box.top - middle), Math.abs(box.bottom - middle));
    };
    const nearest = answers().sort((a, b) => distance(a) - distance(b))[0];
    if (nearest) hold(nearest);
    else explainNothingFound();
  }, true);

  /** Opens the card for one answer, away from the mouse. */
  function hold(ref: SectionRef) {
    panel.closeCard();
    current = ref;
    held = true;
    openCard(ref);
  }

  function openAnswer(index: number) {
    chooser.stop();
    const ref = answers()[index];
    if (!ref) return explainNothingFound();
    (questionOf(ref)?.parts[0] ?? ref.parts[0])!.scrollIntoView({ block: "center" });
    // The page may still be settling after the jump.
    setTimeout(() => hold(ref), 120);
  }

  function explainNothingFound() {
    panel.messagesIn(site.view());
    const { state } = status();
    if (state === "unreadable") tellUnreadable();
    else if (state === "elsewhere") panel.problem(`Open a ${site.name} chat first`, "ChatLeaf saves the answers inside a chat.", [{ label: "Close", run() {} }]);
    else panel.problem("No finished answer on screen", "Wait for the answer to finish, or scroll to one.", [{ label: "Close", run() {} }]);
  }

  function status(): Status {
    const sections = site.listSections();
    const finished = sections.filter(isAnswer);
    // A first question has no answer for a while, and a chat takes a moment to appear. Neither means that the page has changed.
    const soon = sections.some((s) => s.writing) || (sections.length > 0 && sections.every((s) => !s.loaded))
      || (sections.length === 1 && sections[0]!.kind === "prompt") || (!sections.length && Date.now() - arrived() < 3000);
    const state = finished.length ? "ready" : soon && site.expectsSections(new URL(location.href)) ? "nothing" : site.expectsSections(new URL(location.href)) ? "unreadable" : "elsewhere";
    // The cleaned text, so labels and buttons on the page do not get in.
    const start = (ref: SectionRef) => {
      const { body } = new DOMParser().parseFromString(site.readSection(ref).section.html.replace(/<(?=\/?(p|li|h\d|td|th|pre|br|tr)\b)/g, " <"), "text/html");
      return (body.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
    };
    return {
      state,
      title: state === "ready" ? site.title() : "",
      answers: finished.map((ref, index) => {
        const question = questionOf(ref, sections);
        return { index, question: question?.loaded ? start(question) : "", start: start(ref) };
      }),
      details: describePage(sections.slice(-2).map((s) => s.element)),
    };
  }

  /** When this chat was opened. The page changes chats without loading again. */
  function arrived() {
    if (visit.href !== location.href) visit = { href: location.href, since: Date.now(), told: false };
    return visit.since;
  }

  function tellUnreadable(quiet = false) {
    visit.told = true;
    panel.messagesIn(site.view());
    panel.problem(`ChatLeaf cannot read this ${site.name} page yet`, "Try reloading the page first. If that does not help, copy the page details and add them to a bug report. They describe how the page is built and hold none of your chat text.", [
      { label: "Reload the page", run: () => location.reload() },
      { label: "Copy page details", run: async () => {
        await navigator.clipboard.writeText(status().details);
        panel.note("Copied the page details", "Paste them into a bug report for ChatLeaf.");
      } },
      { label: "Close", run() {} },
    ], quiet);
  }

  /** Staying silent would look like the extension is not installed. */
  function speakUpIfUnreadable() {
    if (Date.now() - arrived() < 8000 || visit.told) return;
    visit.told = true; // one check per page
    const text = document.querySelector("main")?.textContent?.length ?? 0;
    if (text > 400 && status().state === "unreadable") tellUnreadable(true);
  }

  /** The question just before an answer. */
  function questionOf(answer: SectionRef, all = site.listSections()): SectionRef | undefined {
    const before = all[all.findIndex((s) => s.element === answer.element) - 1];
    return before?.kind === "prompt" ? before : undefined;
  }

  function read(answer: SectionRef) {
    const question = questionOf(answer);
    const list = question?.loaded && withQuestion ? [question, answer] : [answer];
    const parts = list.map((ref) => (ref === answer ? readAnswer(ref) : site.readSection(ref)));
    const doc: ExportDoc = {
      title: site.title(),
      sourceName: site.name,
      sourceUrl: location.origin + location.pathname,
      exportedAt: new Date(),
      sections: parts.map((p) => p.section),
      assets: [],
      linked: {},
    };
    return { doc, question, pictures: parts.flatMap((p) => p.pictures), empty: !parts.at(-1)?.section.html };
  }

  function readAnswer(answer: SectionRef) {
    if (codes.id !== answer.id) codes = { id: answer.id, map: new Map() };
    return site.readSection(answer, codes.map);
  }

  /** Scrolls through long code until all of it has been on the page, then comes back. Returns false when the person closed the card meanwhile. */
  async function fill(answer: SectionRef): Promise<boolean> {
    const same = () => site.listSections().find((s) => s.id === answer.id);
    const open = panel.cardIsOpen;
    const stop = (filling = new AbortController());
    const scroller = site.scroller();
    const goBack = bookmark(scroller, () => {
      const ref = same();
      return ref && boxOf(ref.parts).top;
    });
    try {
      await loadCode({
        scroller,
        view: () => site.view(),
        look: () => {
          if (open && !panel.cardIsOpen) stop.abort();
          const ref = same();
          if (!ref) return "gone";
          readAnswer(ref);
          return site.codeGap(ref, codes.map);
        },
        back: goBack,
        signal: stop.signal,
      });
    } catch (error) {
      if (!stop.signal.aborted) throw error;
    } finally {
      await goBack();
      filling = undefined;
    }
    return !stop.signal.aborted;
  }

  const cannotRead = () => panel.problem("ChatLeaf could not read this answer", "Nothing was saved. Reload the page and try again.", [{ label: "Reload the page", run: () => location.reload() }, { label: "Close", run() {} }]);

  function openCard(answer: SectionRef) {
    try {
      const { doc, question, pictures, empty } = read(answer);
      if (empty) return cannotRead();
      panel.showCard(draftOf(doc, question, pictures));
      showAt(answer, site.view());
    } catch (error) {
      console.error("ChatLeaf:", error);
      cannotRead();
    }
  }

  function draftOf(doc: ExportDoc, question: SectionRef | undefined, pictures: { id: string; src: string }[]): Draft {
    const page = document.implementation.createHTMLDocument("").body;
    const title = page.appendChild(page.ownerDocument.createElement("h1"));
    title.textContent = doc.title;
    for (const section of doc.sections) {
      const who = page.appendChild(page.ownerDocument.createElement("p"));
      who.className = "who";
      who.textContent = section.label ?? "";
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
    return {
      name: fileName(doc.title) || "chat",
      about: `${join(contents)}.`,
      html: page.innerHTML,
      question: question && { included: withQuestion, missing: !question.loaded },
      warning: question && !question.loaded ? "Your question is not loaded on the page. Scroll up to it to include it." : undefined,
      hint: count("[data-incomplete]") ? "This answer has long code. ChatLeaf scrolls through it when you save, then comes back. Esc stops it." : undefined,
    };
  }

  /** The answer with its pictures copied, or undefined when that needs a decision first. */
  async function collect(answer: SectionRef, accept: boolean, again: (accept: boolean) => void, without: string): Promise<ExportDoc | undefined> {
    const { doc, pictures, empty } = read(answer);
    if (empty) return void cannotRead();
    // Pictures first: scrolling through code can take them off the page.
    const { assets, linked, failed } = await collectPictures(pictures);
    const cut = () => doc.sections.at(-1)!.html.includes('data-incomplete=""');
    if (cut() && !accept) {
      if (!(await fill(answer))) return undefined;
      const now = site.listSections().find((s) => s.id === answer.id);
      if (now) doc.sections[doc.sections.length - 1] = readAnswer(now).section;
    }
    if ((failed.length || cut()) && !accept) {
      panel.closeCard();
      const [title, detail, label] = failed.length
        ? [`${plural(failed.length, "picture")} could not be saved`, "Scroll until every picture shows, then try again. Or go on without, and the document marks the place.", `${without} without ${failed.length === 1 ? "it" : "them"}`]
        : ["Some lines of code did not load", "ChatLeaf scrolled through the code, but the page did not show all of it. Reloading the page can help. Or go on without, and the document marks the place.", `${without} anyway`];
      return void panel.problem(title, detail, [
        { label: "Try again", run: () => again(false) },
        { label, run: () => again(true) },
        { label: "Cancel", run() {} },
      ]);
    }
    return { ...doc, assets, linked };
  }

  async function preview(answer: SectionRef, accept = false): Promise<void> {
    try {
      const doc = await collect(answer, accept, (yes) => preview(answer, yes), "Preview");
      if (!doc) return;
      await openPreview(doc);
      panel.closeCard(true);
    } catch (error) {
      console.error("ChatLeaf:", error);
      // After an update, the old copy of ChatLeaf on this page can no longer open tabs.
      panel.problem("The preview could not open", "If ChatLeaf was just updated, reload this page and try again.", [{ label: "Reload the page", run: () => location.reload() }, { label: "Close", run() {} }]);
    }
  }

  async function save(answer: SectionRef, accept = false): Promise<void> {
    try {
      const doc = await collect(answer, accept, (yes) => save(answer, yes), "Save");
      if (!doc) return;
      const { assets, linked } = doc;
      const file = markdownFile(doc);
      download(file);
      panel.closeCard(true);
      const online = Object.keys(linked).length;
      panel.note(`Saved ${file.name}`, [
        assets.length ? `It holds the text and ${plural(assets.length, "picture")}.` : "",
        "Find it in your downloads.",
        online ? `${plural(online, "picture")} could not be copied, so the file links to ${online === 1 ? "it" : "them"} online.` : "",
      ].filter(Boolean).join(" "));
    } catch (error) {
      console.error("ChatLeaf:", error);
      cannotRead();
    }
  }

  async function copy(answer: SectionRef): Promise<void> {
    try {
      const { doc, pictures, empty } = read(answer);
      if (empty) return cannotRead();
      const last = doc.sections.length - 1;
      if (doc.sections[last]!.html.includes('data-incomplete=""')) {
        if (!(await fill(answer))) return;
        const now = site.listSections().find((s) => s.id === answer.id);
        if (now) doc.sections[last] = readAnswer(now).section;
      }
      await write(toMarkdown(doc, () => undefined), [
        doc.sections[last]!.html.includes('data-incomplete=""') ? "Some lines of code did not load. The text marks where." : "",
        pictures.length ? `${plural(pictures.length, "picture")} left out. Save Markdown keeps pictures.` : "",
      ].filter(Boolean).join(" "));
    } catch (error) {
      console.error("ChatLeaf:", error);
      cannotRead();
    }
  }

  /** The browser allows copying only soon after a click, and loading code can take longer than that. */
  async function write(text: string, detail: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      panel.closeCard(true);
      panel.note("Copied as Markdown", detail);
    } catch {
      panel.closeCard();
      panel.problem("The text is ready to copy", "The browser needs one more click before it allows that.", [{ label: "Copy now", run: () => void write(text, detail) }, { label: "Cancel", run() {} }]);
    }
  }

  return { status, openAnswer, choose: () => (answers().length ? chooser.start() : explainNothingFound()) };
}
