import { writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { claudeChat, expect, saveButton, shot, signedInChat, test } from "./support/chrome";
import { bar, start } from "./support/long-chat";
import { CHAT, cutOff } from "./support/preview-page";

test.describe.configure({ timeout: 45_000 });

const CLAUDE = "https://claude.ai/chat/00000000-0000-0000-0000-000000000000";
const pagesIn = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g)?.length;
const list = (tab: Page) => tab.getByRole("list", { name: "Parts" }).getByRole("listitem");
const titles = (tab: Page) => list(tab).locator("b");
const heads = (tab: Page) => tab.locator(".flow .part-head h2");
const ready = (tab: Page) => expect(tab.locator("#count")).toHaveText(/^\d+ pages?$|^No pages yet$/, { timeout: 8_000 });
const undo = (tab: Page) => tab.getByRole("button", { name: "Undo" });

async function addAnswer(page: Page, turn = "t1") {
  const answer = page.locator(turn === "claude" ? "[data-reply-words]" : `[data-turn-key="${turn}"] [data-markdown-text-style]`).last();
  await answer.scrollIntoViewIfNeeded();
  await answer.hover({ position: { x: 20, y: 10 } });
  await saveButton(page).click();
  await page.getByRole("button", { name: "Add to binder" }).click();
  await expect(page.getByText("Added to your binder")).toBeVisible({ timeout: 10_000 }); // the first time, the browser starts ChatLeaf's background script
}
async function openBinder(page: Page) {
  const [tab] = await Promise.all([page.context().waitForEvent("page", { timeout: 10_000 }), page.getByRole("button", { name: "Open binder" }).click()]);
  await ready(tab);
  return tab;
}

test("collects from a chat, another chat and a website, and makes one PDF", async ({ open, site, toolbar }) => {
  const chat = await open(signedInChat, CHAT);
  await addAnswer(chat);
  await shot(chat, "binder-added");
  await expect(chat.getByText("It holds 1 part now.")).toBeVisible();
  const claude = await open(claudeChat, CLAUDE);
  await addAnswer(claude, "claude");
  await expect(claude.getByText("It holds 2 parts now.")).toBeVisible();
  const page = await site();
  await (await toolbar(page)).press("Save this page");
  await shot(page, "binder-card");
  await page.getByRole("button", { name: "Add to binder" }).click();
  await expect(page.getByText("It holds 3 parts now.")).toBeVisible();
  const window = await toolbar(page, "binder-popup");
  expect(window.text).toContain("Open binder (3)");

  const tab = await openBinder(page);
  await expect(titles(tab)).toHaveCount(3);
  await expect(titles(tab).first()).toHaveText("Rain garden plan");
  await expect(titles(tab).last()).toHaveText("How to dig a rain garden");
  await shot(tab, "binder-page");
  await expect(tab.locator(".contents .entry")).toHaveText(["Rain garden plan, ChatGPT", "Rain garden plan, Claude", "How to dig a rain garden", "Sources"]); // one title, two assistants
  await expect(list(tab).first().locator("span")).toHaveText(/^ChatGPT: Plan a rain garden for a small yard\. Keep it/);
  const inRow = await list(tab).evaluateAll((all) => all.every((li) => [...li.querySelectorAll("b, span")].every((el) => el.getBoundingClientRect().left >= li.getBoundingClientRect().left && el.getBoundingClientRect().right <= li.querySelector('[data-do="up"]')!.getBoundingClientRect().left)));
  expect(inRow).toBe(true);
  await expect(tab.locator(".sheet img")).toHaveCount(await tab.evaluate(() => [...document.querySelectorAll<HTMLImageElement>(".sheet img")].filter((i) => i.complete && i.naturalWidth).length));
  await expect(tab.locator("#notice")).toBeHidden();
  await expect(heads(tab)).toHaveText(["Rain garden plan", await titles(tab).nth(1).innerText(), "How to dig a rain garden", "Sources"]);
  await expect(tab.locator(".part-head p").first()).toHaveText(/^ChatGPT, \d+ \w+ \d{4}$/);
  await expect(tab.locator(".sources li")).toHaveCount(3);
  await expect(tab.locator(".sources a").last()).toHaveAttribute("href", "https://garden.example/dig?id=7");
  for (const [style, name] of [["Report", "report"], ["Plain", "plain"]] as const) {
    await tab.getByRole("radio", { name: style }).check({ force: true });
    await expect(tab.locator("#sheets")).toHaveClass(name === "report" ? "as-report" : "as-chat");
    expect(await cutOff(tab), style).toEqual([]);
    const numbers = await tab.locator(".contents a").evaluateAll((all) => all.map((a) => [Number(a.querySelector(".page")!.textContent), [...document.querySelectorAll(".sheet")].findIndex((s) => s.querySelector(a.getAttribute("href")!)) + 1]));
    for (const [shown, real] of numbers) expect(shown).toBe(real);
    if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/binder-${name}.pdf`, await tab.pdf({ preferCSSPageSize: true, printBackground: true }));
  }
  expect(pagesIn(await tab.pdf({ preferCSSPageSize: true, printBackground: true }))).toBe(await tab.locator(".sheet").count());

  const before = await tab.locator(".sheet").count();
  await tab.getByLabel("Each part on a new page").check();
  await expect.poll(() => tab.locator(".sheet").count()).toBeGreaterThan(before);
  await expect(tab.locator(".flow > .part-head:not(:first-child)")).toHaveCount(0);
  await tab.getByLabel("List of sources at the end").uncheck();
  await tab.getByLabel("Where each part comes from").uncheck();
  await expect(heads(tab)).toHaveCount(3);
  await expect(tab.locator(".part-head p")).toHaveCount(0);
});

test("order, titles, text and removed parts are kept when the tab closes", async ({ open }) => {
  const chat = await open(signedInChat, CHAT);
  await addAnswer(chat, "t1");
  const claude = await open(claudeChat, CLAUDE);
  await addAnswer(claude, "claude");
  let tab = await openBinder(claude);
  const [first, second] = await titles(tab).allInnerTexts() as [string, string];
  await expect(list(tab).first().getByRole("button", { name: /^Move up/ })).toHaveAttribute("aria-disabled", "true");
  await list(tab).first().getByRole("button", { name: /^Move down/ }).click();
  await expect(titles(tab)).toHaveText([second, first]);
  await expect(heads(tab)).toHaveText([second, first, "Sources"]);
  await expect(tab.getByText("Moved to place 2 of 2")).toBeVisible();
  await list(tab).last().dragTo(list(tab).first(), { targetPosition: { x: 60, y: 4 } });
  await expect(titles(tab)).toHaveText([first, second]);
  await list(tab).last().dragTo(list(tab).first(), { targetPosition: { x: 60, y: 4 } });
  await expect(titles(tab)).toHaveText([second, first]);

  await tab.getByRole("textbox", { name: "Title" }).fill("Garden club");
  await tab.getByRole("button", { name: "Edit the text" }).click();
  await tab.getByRole("button", { name: "Add text at the top" }).click();
  await tab.keyboard.type("Read this first.");
  await heads(tab).nth(1).click();
  await tab.keyboard.press("ControlOrMeta+a");
  await tab.keyboard.type("Our own plan");
  await tab.keyboard.press("Enter"); // text under the title, not in it
  await tab.keyboard.type("Chosen in March.");
  await tab.waitForTimeout(1300); // kept while typing goes on
  await tab.reload();
  await ready(tab);
  await expect(titles(tab)).toHaveText([second, "Our own plan"]);
  await expect(tab.getByRole("textbox", { name: "Title" })).toHaveValue("Garden club");
  await expect(tab.locator(".doc-head + p")).toHaveText("Read this first.");
  await expect(tab.locator(".part-head + p", { hasText: "Chosen in March." })).toHaveCount(1);
  await expect(tab.locator(".sources")).toContainText("Rain garden plan. ChatGPT"); // the source keeps its own name
  expect(await tab.locator(".sheet img").evaluateAll((all) => (all as HTMLImageElement[]).every((i) => i.naturalWidth > 0))).toBe(true);

  await list(tab).first().getByRole("button", { name: /^Take out/ }).dblclick();
  await expect(titles(tab)).toHaveText(["Our own plan"]);
  await undo(tab).click();
  await expect(titles(tab)).toHaveText([second, "Our own plan"]);
  await list(tab).first().getByRole("button", { name: /^Take out/ }).click();
  await tab.waitForTimeout(600);
  await tab.close();
  await addAnswer(claude, "claude");
  await expect(claude.getByText("It holds 2 parts now.")).toBeVisible();
  tab = await openBinder(claude);
  await expect(titles(tab)).toHaveText(["Our own plan", second]);

  await tab.getByRole("button", { name: "Empty the binder" }).click();
  await expect(tab.getByRole("heading", { name: "Your binder is empty" })).toBeVisible();
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeDisabled();
  await shot(tab, "binder-empty");
  await tab.keyboard.press("ControlOrMeta+z");
  await expect(titles(tab)).toHaveText(["Our own plan", second]);
  await expect(tab.locator(".doc-head + p")).toHaveText("Read this first.");
});

test("a part added while the binder is open appears there, and undo leaves it alone", async ({ open }) => {
  const chat = await open(signedInChat, CHAT);
  await addAnswer(chat, "t1");
  const tab = await openBinder(chat);
  await tab.getByRole("button", { name: "Edit the text" }).click();
  await tab.getByRole("button", { name: "Add text at the top" }).click();
  await tab.keyboard.type("Half a sen");
  await addAnswer(chat, "t1");
  await expect(titles(tab)).toHaveCount(2);
  await expect(tab.getByText("was added at the end")).toBeVisible();
  // Two parts in a row from one chat read as one.
  await expect(heads(tab)).toHaveText(["Rain garden plan", "Sources"]);
  await expect(tab.locator(".question")).toHaveCount(2);
  while (await undo(tab).isEnabled()) await undo(tab).click();
  await expect(titles(tab)).toHaveCount(2);

  // The same tab comes to the front; a second one is not opened.
  const tabs = chat.context().pages().length;
  await chat.getByRole("button", { name: "Open binder" }).click();
  await expect.poll(() => tab.evaluate(() => document.visibilityState)).toBe("visible");
  await chat.waitForTimeout(500);
  expect(chat.context().pages()).toHaveLength(tabs);
  const twin = await chat.context().newPage();
  await twin.goto(tab.url());
  await expect(twin.getByRole("heading", { name: "Your binder is open in another tab" })).toBeVisible();
});

/** Puts a part in from an extension page, with a picture that takes long to open. */
const send = (tab: Page, id: string) => tab.evaluate(async (id) => {
  const c = Object.assign(document.createElement("canvas"), { width: 5000, height: 5000 }), x = c.getContext("2d")!;
  for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${i * 37} 60% 50%)`; x.fillRect((i * 811) % 5000, (i * 467) % 5000, 900, 700); }
  const { runtime } = (globalThis as any).chrome;
  await runtime.sendMessage({ type: "bind-picture", part: id, id: "p", data: c.toDataURL() });
  await runtime.sendMessage({ type: "bind", part: { id, title: `Part ${id}`, sourceName: "Test", sourceUrl: `https://garden.example/${id}`, savedAt: new Date().toISOString(), sections: [{ id: "1", kind: "content", html: '<p>Words</p><p><img data-asset="p" alt="" /></p>', omitted: [] }], linked: {}, pictures: ["p"] } });
}, id);
const stored = (tab: Page) => tab.evaluate(() => new Promise<Record<string, number>>((done) => {
  const request = indexedDB.open("binder");
  request.onsuccess = () => {
    const work = request.result.transaction(["parts", "pictures"]);
    const [parts, pictures] = [work.objectStore("parts").count(), work.objectStore("pictures").count()];
    work.oncomplete = () => { request.result.close(); done({ parts: parts.result, pictures: pictures.result }); };
  };
}));

test("no part is lost when it comes in at a busy moment, and what was taken out is deleted for good", async ({ open, popup }) => {
  await open(signedInChat, CHAT);
  const window = await popup();
  await window.evaluate(() => (globalThis as any).chrome.runtime.sendMessage({ type: "binder" }));
  const binder = () => window.context().pages().find((p) => p.url().includes("?binder"));
  await expect.poll(binder, { timeout: 8_000 }).toBeTruthy();
  const tab = binder()!;
  await expect(tab.getByRole("heading", { name: "Your binder is empty" })).toBeVisible({ timeout: 8_000 });
  // The title changes, and is written, again and again while the part comes in.
  const busy = tab.evaluate(async () => {
    const title = document.querySelector<HTMLInputElement>("#title")!;
    for (let i = 0; i < 600 && !document.querySelector("#part-list li"); i++) {
      title.value = `Busy ${i}`;
      dispatchEvent(new Event("beforeunload")); // writes at once
      await new Promise((r) => setTimeout(r, 20));
    }
  });
  await send(window, "one");
  await expect(titles(tab)).toHaveText(["Part one"], { timeout: 10_000 });
  await busy;
  await tab.waitForTimeout(700);
  // Another one comes in while the binder opens.
  await Promise.all([tab.reload(), send(window, "two")]);
  await expect(titles(tab)).toHaveText(["Part one", "Part two"], { timeout: 10_000 });
  await tab.waitForTimeout(500);
  await tab.reload();
  await expect(titles(tab)).toHaveText(["Part one", "Part two"], { timeout: 10_000 });

  await list(tab).first().getByRole("button", { name: /^Take out/ }).click();
  await tab.waitForTimeout(600);
  await window.reload(); // the binder is open, so undo must still work
  await window.waitForTimeout(300);
  expect(await stored(window)).toEqual({ parts: 2, pictures: 2 });
  await tab.close();
  await window.reload();
  await expect.poll(() => stored(window)).toEqual({ parts: 1, pictures: 1 });
});

test("several ticked messages go in as one part", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await start(page);
  await page.getByRole("checkbox").first().check({ force: true });
  await bar(page).getByRole("button", { name: "More options" }).click();
  await page.getByRole("button", { name: "Add to binder" }).last().click();
  await expect(page.getByText("It holds 1 part now.")).toBeVisible({ timeout: 10_000 });
  const tab = await openBinder(page);
  await expect(titles(tab)).toHaveText(["Rain garden plan"]);
});
