import type { Status } from "../../src/panel/save-one";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
let tabId: number | undefined;
let again = 0;

type Action = { label: string; run: () => void };
function show(title: string, text: string, ...actions: Action[]) {
  find("#state h2").textContent = title;
  find("#state p").textContent = text;
  ["#action", "#other", "#back"].forEach((id, i) => {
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

  if (!status) return show("Open a ChatGPT chat", "ChatLeaf works on chatgpt.com. Already in a chat? It was open before ChatLeaf was added or updated, so reload it once.", { label: "Open ChatGPT", run: visit }, { label: "Reload this page", run: reload });
  if (status.state === "nothing") {
    again = window.setTimeout(check, 1000); // the list appears by itself
    return show("No finished answer yet", "It shows here as soon as ChatGPT has finished writing.");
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

async function visit() {
  await browser.tabs.create({ url: "https://chatgpt.com/" });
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
check();
