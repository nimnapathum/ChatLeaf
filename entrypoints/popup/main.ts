import { countParts, tidyBinder } from "../../src/core/binder";
import type { Request } from "../../src/core/handover";
import type { Status } from "../../src/panel/save-one";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
let tabId: number | undefined;
let again = 0;
/** The websites of this build. The store package has only the first. */
const here = JSON.stringify(browser.runtime.getManifest().content_scripts);
const sites = [["ChatGPT", "https://chatgpt.com/"], ["Claude", "https://claude.ai/new"], ["Gemini", "https://gemini.google.com/app"]].filter(([, url]) => here.includes(new URL(url!).host)) as [string, string][];

/** Saving any website is not in the store package, which asks for no permissions. */
const anyPage = !!browser.runtime.getManifest().permissions?.includes("activeTab");

type Action = { label: string; run: () => void };
function show(title: string, text: string, ...actions: Action[]) {
  find("#state h2").textContent = title;
  find("#state p").textContent = text;
  ["#action", "#other", "#back", "#last"].forEach((id, i) => {
    const button = find<HTMLButtonElement>(id);
    button.hidden = !actions[i];
    button.textContent = actions[i]?.label ?? "";
    button.onclick = actions[i]?.run ?? null;
  });
}

async function check() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  // No reply means ChatLeaf is not running in that tab.
  const status: Status | undefined = tabId ? await browser.tabs.sendMessage(tabId, { type: "status" }).catch(() => undefined) : undefined;
  const list = find("#answers");
  list.hidden = status?.state !== "ready";
  find("#copy").hidden = status?.state !== "ready" && status?.state !== "nothing";
  find("#copy").onclick = () => status && explain(status.details);
  find("#choose").hidden = find("#shortcut").hidden = status?.state !== "ready";
  list.replaceChildren();

  const site = sites.find(([, url]) => tab?.url?.startsWith(new URL(url).origin));
  if (tab && anyPage && (status?.state === "page" || (!status && !site && /^(https?|file):/.test(tab.url ?? "")))) {
    find("#private").textContent = "ChatLeaf reads a page only when you press one of these buttons on it. It saves on this computer and sends the page to no one.";
    return show(tab.title || "This page", "Save its main part as a PDF or Markdown, or choose the part yourself.",
      { label: "Save this page", run: () => onPage(tab.id!, !!status, false) }, { label: "Choose a part of it", run: () => onPage(tab.id!, !!status, true) });
  }
  if (!status && site) return show(`Reload ${site[0]} once`, "This page was open before ChatLeaf was added or updated. After a reload, Save shows beside each answer.", { label: "Reload this page", run: reload });
  if (!status) {
    const names = new Intl.ListFormat("en").format(sites.map(([name]) => name));
    return show("Open a chat", `ChatLeaf works in ${names}${anyPage ? ", and on ordinary web pages" : ""}. Already in a chat? It was open before ChatLeaf was added or updated, so reload it once.`,
      ...sites.map(([name, url]) => ({ label: `Open ${name}`, run: () => visit(url) })), { label: "Reload this page", run: reload });
  }
  if (status.state === "nothing") {
    again = window.setTimeout(check, 1000); // the list appears by itself
    return show("No finished answer yet", `It shows here as soon as ${status.site} has finished writing.`);
  }
  if (status.state === "elsewhere") return show("Open a chat to save an answer", "ChatLeaf saves the answers inside a chat.");
  if (status.state === "unreadable") return show("ChatLeaf cannot read this chat yet", "Try reloading the page first. If that does not help, copy the page details and add them to a bug report. They hold none of your chat text.", { label: "Reload this page", run: reload }, { label: "Copy page details", run: () => copy(status.details) });

  show(status.title, "Choose an answer to save. Scroll the chat to list older ones.");
  // The newest answer is the likeliest choice.
  for (const { index, question, start } of [...status.answers].reverse()) {
    const button = document.createElement("button");
    button.type = "button";
    const first = document.createElement("b");
    first.textContent = question || start || "Answer with a picture";
    button.append(first);
    if (question) {
      const second = document.createElement("span");
      second.textContent = start || "A picture";
      button.append(second);
    }
    button.addEventListener("click", async () => {
      await browser.tabs.sendMessage(tabId!, { type: "open", index }).catch(() => undefined);
      window.close();
    });
    list.appendChild(document.createElement("li")).append(button);
  }
}

find("#choose").addEventListener("click", async () => {
  await browser.tabs.sendMessage(tabId!, { type: "choose" }).catch(() => undefined);
  window.close();
});

/** Puts ChatLeaf on the page, if it is not there yet, and starts it. */
async function onPage(id: number, there: boolean, pick: boolean) {
  try {
    if (!there) await (import.meta.env.MANIFEST_VERSION === 2 ? browser.tabs.executeScript(id, { file: "/page.js" }) : browser.scripting.executeScript({ target: { tabId: id }, files: ["/page.js"] }));
    await browser.tabs.sendMessage(id, { type: "page", pick } satisfies Request);
    window.close();
  } catch (error) {
    console.error("ChatLeaf:", error);
    show("ChatLeaf cannot work on this page", "Browsers keep extensions out of their own pages, their stores and PDF files. On an ordinary page, reload it and try again.", { label: "Reload this page", run: reload });
  }
}

async function visit(url: string) {
  await browser.tabs.create({ url });
  window.close();
}

function explain(details: string) {
  clearTimeout(again);
  find("#answers").hidden = find("#choose").hidden = find("#copy").hidden = find("#shortcut").hidden = true;
  show("Something wrong?", "Try reloading the page first. If that does not help, copy the page details and add them to a bug report. They describe how the page is built and hold none of your chat text.", { label: "Reload this page", run: reload }, { label: "Copy page details", run: () => copy(details) }, { label: "Go back", run: check });
}

async function reload() {
  if (tabId) await browser.tabs.reload(tabId);
  window.close();
}

async function copy(details: string) {
  await navigator.clipboard.writeText(details);
  show("Copied the page details", `Now paste them into a bug report for ChatLeaf. It is ${details.split("\n").length} lines of plain text, so you can read it first.`);
  find("#answers").hidden = find("#choose").hidden = find("#copy").hidden = find("#shortcut").hidden = true;
}

find("#keys").textContent = /Mac/.test(navigator.platform) ? "Option+Shift+S" : "Alt+Shift+S";
countParts().then((n) => {
  find("#binder").textContent = `Open binder (${n.toLocaleString("en")})`;
  find("#binder").hidden = !n;
}).then(tidyBinder).catch((error) => console.error("ChatLeaf:", error));
find("#binder").addEventListener("click", async () => {
  await browser.runtime.sendMessage({ type: "binder" } satisfies Request);
  window.close();
});
check();
