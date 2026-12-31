import type { Page } from "@playwright/test";
import { expect, shot, signedInChat, test } from "./support/chrome";
import { CHAT, cutOff, longChat, preview } from "./support/preview-page";

test.describe.configure({ timeout: 45_000 });

const text = (tab: Page) => tab.locator(".flow").evaluateAll((all) => all.map((f) => f.textContent).join("\n"));
const edit = (tab: Page) => tab.getByRole("button", { name: "Edit the text" }).click();
const undo = (tab: Page) => tab.getByRole("button", { name: "Undo" });
const typing = (tab: Page) => tab.locator(".typing");
const pagesIn = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g)?.length;

/** Clicks right behind some words. */
async function clickAfter(tab: Page, words: string, nth = 0) {
  const at = await tab.evaluate(([find, n]) => {
    const walker = document.createTreeWalker(document.querySelector("#sheets")!, NodeFilter.SHOW_TEXT);
    for (let left = n as number; walker.nextNode();) {
      const i = walker.currentNode.textContent!.indexOf(find as string);
      if (i < 0 || left--) continue;
      walker.currentNode.parentElement!.scrollIntoView({ block: "center" });
      const range = document.createRange();
      range.setStart(walker.currentNode, i + (find as string).length - 1);
      range.setEnd(walker.currentNode, i + (find as string).length);
      const box = range.getBoundingClientRect();
      return { x: Math.round(box.right), y: box.top + box.height / 2 };
    }
    return null;
  }, [words, nth] as const);
  expect(at, words).not.toBeNull();
  await tab.mouse.click(at!.x, at!.y);
}

test("fixes a word where someone clicks, and undo brings it back", async ({ open }) => {
  const tab = await preview(await open(signedInChat, CHAT), "t1");
  const before = await text(tab);
  await clickAfter(tab, "cheap"); // without editing, the page is only looked at
  await expect(typing(tab)).toHaveCount(0);
  await edit(tab);
  expect(await text(tab)).toBe(before);
  await clickAfter(tab, "cheap");
  await expect(typing(tab)).toBeFocused();
  await tab.keyboard.type(" and simple");
  await expect(undo(tab)).toBeEnabled();
  await shot(tab, "edit-typing");
  await tab.keyboard.press("Escape");
  await expect(tab.locator(".question")).toContainText("Keep it *cheap and simple*.");
  await expect(typing(tab)).toHaveCount(0);
  await expect(undo(tab)).toBeEnabled();
  await tab.keyboard.press("ControlOrMeta+z");
  expect(await text(tab)).toBe(before);
  await tab.keyboard.press("ControlOrMeta+Shift+z");
  await expect(tab.locator(".question")).toContainText("and simple");
  await undo(tab).click();
  await expect(undo(tab)).toBeDisabled();
  expect(await text(tab)).toBe(before);
});

test("removes a paragraph, a list item, a table row and a whole table", async ({ open }) => {
  const tab = await preview(await open(signedInChat, CHAT), "t1");
  await edit(tab);
  const tools = tab.getByRole("group", { name: "Chosen piece" });
  await expect(tools).toBeHidden();
  const rows = tab.locator(".flow tr");
  const rowsBefore = await rows.count();
  await tab.locator(".flow td").first().click();
  await tools.getByRole("button", { name: "Remove this row" }).hover();
  await shot(tab, "edit-row");
  await tools.getByRole("button", { name: "Remove this row" }).dblclick();
  await expect(rows).toHaveCount(rowsBefore - 1); // a double click removes one
  await tab.getByRole("button", { name: "Remove the whole table" }).click();
  await expect(tab.locator(".flow table")).toHaveCount(0);
  await expect(tab.getByText("Table removed")).toBeVisible();

  const items = tab.locator(".flow li");
  const itemsBefore = await items.count();
  await items.first().locator("[data-piece]").first().click();
  await tools.getByRole("button", { name: "Remove this item" }).click();
  await expect(items).toHaveCount(itemsBefore - 1);
  for (let i = 0; i < 3; i++) await undo(tab).click();
  await expect(rows).toHaveCount(rowsBefore);
  await expect(items).toHaveCount(itemsBefore);
  expect(await cutOff(tab)).toEqual([]);
});

test("adds text at the top, between paragraphs, in lists and in tables", async ({ open }) => {
  const tab = await preview(await open(signedInChat, CHAT), "t1");
  const before = await text(tab);
  await edit(tab);
  await tab.getByRole("button", { name: "Add text at the top" }).click();
  await expect(typing(tab)).toBeFocused();
  await shot(tab, "edit-new");
  await tab.keyboard.type("Notes for the garden club.");
  await tab.keyboard.press("Enter");
  await tab.keyboard.type("Second note");
  await tab.keyboard.press("Enter"); // an empty paragraph disappears again
  await tab.keyboard.press("Escape");
  await expect(tab.locator(".doc-head + p")).toHaveText("Notes for the garden club.");
  await expect(tab.locator(".doc-head + p + p")).toHaveText("Second note");
  await expect(tab.locator(".doc-head + p + p + .question")).toHaveCount(1);

  const items = tab.locator(".flow li");
  const n = await items.count();
  await items.first().locator("[data-piece]").first().click();
  await tab.getByRole("button", { name: "Add an item below" }).click();
  await tab.keyboard.type("A new item");
  await tab.locator(".flow td").first().click();
  await expect(items).toHaveCount(n + 1);
  await expect(items.nth(1)).toHaveText("A new item");
  const rows = tab.locator(".flow tr");
  const r = await rows.count();
  await tab.getByRole("button", { name: "Add a row below" }).click();
  await tab.keyboard.type("Fern");
  await tab.getByRole("button", { name: "Done editing" }).click();
  await expect(rows).toHaveCount(r + 1);
  await expect(rows.nth(2).locator("td").first()).toHaveText("Fern");
  await expect(tab.locator("#sheets :is([tabindex='-1'], [contenteditable], .chosen)")).toHaveCount(0);
  await tab.getByRole("radio", { name: "Report" }).check({ force: true });
  await expect(tab.locator(".flow")).toContainText(["Notes for the garden club."]);
  await shot(tab, "edit-report");

  await edit(tab);
  while (await undo(tab).isEnabled()) await undo(tab).click();
  await tab.getByRole("radio", { name: "Chat" }).check({ force: true });
  await expect.poll(() => text(tab)).toBe(before);
});

test("Enter splits a paragraph and keeps its bold words and links", async ({ open }) => {
  const tab = await preview(await open(longChat, CHAT), "t2");
  await edit(tab);
  await clickAfter(tab, "[p1]");
  await tab.keyboard.press("Enter");
  await tab.keyboard.type("Mine: ");
  await tab.keyboard.press("Escape");
  const found = await tab.locator(".flow p").evaluateAll((all) => all.map((p) => p.textContent!));
  const at = found.indexOf("[p1]");
  expect(at).toBeGreaterThan(0);
  expect(found[at + 1]).toMatch(/^Mine: \w+/);
  await expect(tab.locator(".flow strong", { hasText: "[p1_bold]" })).toHaveCount(1);
  await expect(tab.locator('.flow a[href="https://example.org/1"]')).toHaveText("[p1_link]");

  // An equation in a sentence stays whole, and can be removed like a letter.
  const sentence = tab.locator(".flow p", { hasText: "in the line" });
  const equation = sentence.locator("[role=math]");
  await clickAfter(tab, "A short one,");
  await tab.keyboard.type(" but famous,");
  await clickAfter(tab, "sits in the line");
  await tab.keyboard.type(" of text");
  await tab.keyboard.press("Escape");
  await expect(sentence).toHaveText(/^A short one, but famous, .*, sits in the line of text\.$/);
  await expect(equation.locator(".katex-html")).toHaveCount(1);
  await clickAfter(tab, ", sits");
  for (let i = 0; i < 7; i++) await tab.keyboard.press("Backspace");
  await tab.keyboard.press("Escape");
  await expect(equation).toHaveCount(0);
  await expect(sentence).toHaveText("A short one, but famous, in the line of text.");
});

test("a paragraph and code that run over two pages are changed as one, and nothing is lost", async ({ open }) => {
  const tab = await preview(await open(longChat, CHAT), "t2");
  await edit(tab);
  const words = (s: string) => s.replace(/\s+/g, " ").trim();
  const paragraph = tab.locator(".flow > p.continued").first();
  const id = await paragraph.getAttribute("data-piece");
  const whole = async () => words(await tab.locator(`[data-piece="${id}"]`).evaluateAll((all) => all.map((p) => p.textContent).join("")));
  const before = await whole();
  const above = words((await tab.locator(`[data-piece="${id}"]`).first().textContent())!);
  await paragraph.scrollIntoViewIfNeeded();
  const box = (await paragraph.boundingBox())!;
  await tab.mouse.click(box.x + 1, box.y + 8); // the first letter on the second page
  await tab.keyboard.type("HERE ");
  await shot(tab, "edit-split");
  await tab.keyboard.press("Escape");
  expect(await whole()).toBe(`${above} HERE${before.slice(above.length)}`);

  const code = () => tab.locator(".flow pre").evaluateAll((all) => all.map((p) => p.textContent).join(""));
  const codeBefore = await code();
  await clickAfter(tab, "# note 70");
  await tab.keyboard.press("Enter");
  await tab.keyboard.type("extra = 1");
  await tab.keyboard.press("Escape");
  expect(await code()).toBe(codeBefore.replace("# note 70\n", "# note 70\nextra = 1\n"));
  await expect(tab.locator(".flow pre .hljs-number", { hasText: /^1$/ })).not.toHaveCount(0); // coloured again
  expect(await cutOff(tab)).toEqual([]);
  const sheets = await tab.locator(".sheet").count();
  expect(pagesIn(await tab.pdf({ preferCSSPageSize: true, printBackground: true }))).toBe(sheets);
});

test("works with the keyboard alone", async ({ open }) => {
  const tab = await preview(await open(signedInChat, CHAT), "t1");
  await tab.getByRole("button", { name: "Edit the text" }).focus();
  await tab.keyboard.press("Enter");
  await expect(tab.getByRole("button", { name: "Done editing" })).toBeFocused();
  await tab.locator("#desk").focus();
  await tab.keyboard.press("Tab");
  await expect(tab.locator(".doc-head a")).toBeFocused();
  await tab.keyboard.press("Tab");
  const picture = tab.locator(".flow [data-piece]").first();
  await expect(picture).toBeFocused();
  await tab.keyboard.press("Enter"); // a picture has no words to change
  await expect(typing(tab)).toHaveCount(0);
  await tab.keyboard.press("ArrowDown");
  const first = tab.locator(".flow [data-piece]").nth(1);
  await expect(first).toBeFocused();
  await tab.keyboard.press("ArrowDown");
  await expect(first).not.toBeFocused();
  await tab.keyboard.press("ArrowUp");
  await expect(first).toBeFocused();
  await tab.keyboard.press("Enter");
  await tab.keyboard.type(" Thanks!");
  await tab.keyboard.press("Escape");
  await expect(first).toBeFocused();
  await expect(first).toHaveText(/ Thanks!$/);
  const all = tab.locator(".flow [data-piece]");
  const n = await all.count();
  await tab.keyboard.press("Tab");
  await expect(tab.getByRole("button", { name: /^Add/ }).first()).toBeFocused();
  await first.focus();
  await tab.keyboard.press("Delete");
  await expect(all).toHaveCount(n - 1);
  await expect(all.nth(1)).toBeFocused();
});

test("pasted text comes in plain, and closing the tab asks first", async ({ open }) => {
  const tab = await preview(await open(signedInChat, CHAT), "t1");
  await edit(tab);
  await tab.getByRole("button", { name: "Add text at the top" }).click();
  await tab.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/html", "<h1 style='color:red' onclick='x()'>One</h1><img src=x onerror='window.hacked=1'>");
    data.setData("text/plain", "One <b>\n\nTwo");
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    document.execCommand("insertText", false, "Typed");
  });
  // A page cannot start a real paste, so the clipboard is used.
  await tab.keyboard.press("ControlOrMeta+a");
  await tab.evaluate(() => navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob(["<h1 style='color:red'>One</h1><p>Two</p>"], { type: "text/html" }), "text/plain": new Blob(["One <b>\n\nTwo"], { type: "text/plain" }) })]));
  await tab.keyboard.press("ControlOrMeta+v");
  await tab.keyboard.press("Escape");
  await expect(tab.locator(".doc-head + p")).toHaveText("One <b>");
  await expect(tab.locator(".doc-head + p + p")).toHaveText("Two");
  expect(await tab.locator(".flow [style*=red]").count()).toBe(0);

  const asked = tab.waitForEvent("dialog");
  void tab.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await expect(tab.locator(".doc-head + p")).toHaveText("One <b>");

  while (await undo(tab).isEnabled()) await undo(tab).click();
  const closed = tab.waitForEvent("close");
  void tab.close({ runBeforeUnload: true }); // nothing to lose any more
  await closed;
});

test("fits a narrow window, and typing goes on when the paper changes", async ({ open }) => {
  const tab = await preview(await open(signedInChat, CHAT), "t1");
  await tab.setViewportSize({ width: 390, height: 780 });
  await edit(tab);
  await clickAfter(tab, "in spring");
  await tab.keyboard.type(" or autumn");
  await shot(tab, "edit-narrow");
  const tools = (await tab.getByRole("group", { name: "Chosen piece" }).boundingBox())!;
  expect(tools.x + tools.width).toBeLessThanOrEqual(390);
  expect(await tab.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await tab.evaluate(() => { const size = document.querySelector<HTMLInputElement>("[name=size]:not(:checked)")!; size.checked = true; size.dispatchEvent(new Event("input", { bubbles: true })); });
  await expect(typing(tab)).toBeFocused();
  await tab.keyboard.type("!");
  await tab.keyboard.press("Escape");
  await expect(tab.locator(".flow li").first()).toHaveText("Plant in spring or autumn!.");
  await undo(tab).click();
  await expect(undo(tab)).toBeDisabled(); // it was one step
});

test("a space stays when the pages are made again in the middle of a sentence", async ({ open }) => {
  const tab = await preview(await open(signedInChat, CHAT), "t1");
  await edit(tab);
  await tab.getByRole("button", { name: "Add text at the top" }).click();
  for (const word of ["Read ", "this ", "first."]) {
    await tab.keyboard.type(word);
    await tab.evaluate(() => { document.querySelector("#title")!.dispatchEvent(new Event("input", { bubbles: true })); return new Promise((r) => setTimeout(r, 350)); });
    await expect(typing(tab)).toBeFocused();
  }
  await tab.keyboard.press("Escape");
  await expect(tab.locator(".doc-head + p")).toHaveText("Read this first.");
});
