import { strFromU8, unzipSync } from "fflate";
import type { Page } from "@playwright/test";
import { expect, saveButton, saved, shot, signedInChat, test } from "./support/chrome";
import { CODE, editorScript, withCode } from "./support/code-editor";
import { bar, CHAT, headings, longChat, start } from "./support/long-chat";

const codeIn = (markdown: string) => /```javascript\n([\s\S]*?)\n```/.exec(markdown)?.[1];
const answer = (page: Page) => page.locator('[data-turn-key="t2"] [data-markdown-text-style]').last();
const place = (page: Page) => page.evaluate(() => Math.round(document.querySelector("[data-app-action-timeline-scroll]")!.scrollTop));
const openCard = async (page: Page) => {
  await page.locator('[data-turn-key="t2"] .bubble').last().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(200);
  await answer(page).hover({ position: { x: 10, y: 10 } });
  await saveButton(page).click();
};
const drawn = (page: Page) => page.locator('[data-turn-key="t2"] .cm-line').count();
const lines = CODE.split("\n").length;
test.describe.configure({ timeout: 30_000 });

for (const [name, options] of [["in one long page", {}], ["in a box that scrolls by itself", { height: "400px" }]] as const) {
  test(`saves every line of long code ${name}, and comes back`, async ({ open }) => {
    const page = await open(await withCode(signedInChat, CODE, options), CHAT);
    await openCard(page);
    expect(await drawn(page)).toBeLessThan(lines / 3); // the editor really hides most of it
    await expect(page.getByRole("dialog")).toContainText("ChatLeaf scrolls through it when you save");
    await shot(page, "code-card");
    const before = await place(page);
    const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click(), 15_000);
    const text = strFromU8(file.bytes);
    expect(codeIn(text)).toBe(CODE);
    expect(text).toContain("Work out the water it holds");
    expect(Math.abs(await place(page) - before)).toBeLessThan(3);
  });
}

test("saves every line when long lines wrap", async ({ open }) => {
  const code = Array.from({ length: 700 }, (_, i) => `const line_${i} = [${`"word ${i}", `.repeat((i * 7) % 40)}];`).join("\n");
  const page = await open(await withCode(signedInChat, code, { wrap: true }), CHAT);
  await openCard(page);
  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click(), 15_000);
  expect(codeIn(strFromU8(file.bytes))).toBe(code);
});

test("previews and copies every line", async ({ open }) => {
  const page = await open(await withCode(signedInChat), CHAT);
  await openCard(page);
  await page.getByRole("button", { name: "Copy with formatting" }).click();
  await expect(page.getByText("Copied with formatting")).toBeVisible({ timeout: 10_000 });
  expect(codeIn(await page.evaluate(() => navigator.clipboard.readText()))).toBe(CODE);

  await openCard(page);
  const [tab] = await Promise.all([page.context().waitForEvent("page", { timeout: 15_000 }), page.getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 15_000 });
  expect((await tab.locator(".flow pre").allTextContents()).join("").replace(/\n/g, "")).toBe(CODE.replace(/\n/g, ""));
});

test("Esc stops loading, and nothing is saved", async ({ open }) => {
  const page = await open(await withCode(signedInChat, CODE.repeat(6)), CHAT);
  await openCard(page);
  const before = await place(page);
  let files = 0;
  page.on("download", () => files++);
  await page.getByRole("button", { name: "Save Markdown" }).click();
  await expect.poll(() => place(page)).not.toBe(before);
  await shot(page, "code-card-loading");
  await page.keyboard.press("Escape");
  await expect.poll(() => place(page)).toBe(before);
  await page.waitForTimeout(500);
  expect(files).toBe(0);
  await expect(page.getByRole("alertdialog")).toBeHidden();
});

test("says so when lines never appear", async ({ open }) => {
  // The editor is frozen: a copy of its elements that no longer reacts.
  const page = await open(await withCode(signedInChat, CODE, {}, 'setTimeout(() => document.querySelectorAll(".cm-editor").forEach((e) => e.replaceWith(e.cloneNode(true))), 300);'), CHAT);
  await page.waitForTimeout(400);
  await openCard(page);
  await page.getByRole("button", { name: "Save Markdown" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Some lines of code did not load", { timeout: 10_000 });
  await shot(page, "code-missing");
  const file = await saved(page, () => page.getByRole("button", { name: "Save anyway" }).click());
  expect(strFromU8(file.bytes)).toContain("[ChatLeaf: some lines were not loaded on the page]");
});

/** The chat of 120 messages, where answers 20 and 58 hold long code. */
const chatWithCode = async () => {
  const editor = await editorScript();
  return longChat.replace("<script>", () => `<script>${editor}</script><script>`)
    .replace("const img = el.querySelector", () => `if (n === 20 || n === 58) {
        el.style.height = "auto"; el.style.minHeight = "0"; new ResizeObserver(() => { if (el.isConnected && el.offsetHeight !== heights[i]) { heights[i] = el.offsetHeight; draw(); } }).observe(el);
        const block = document.createElement("div"); block.dataset.markdownCopy = "code-block";
        block.innerHTML = '<div data-markdown-copy="exclude"><span>JavaScript</span></div>';
        el.querySelector("[data-markdown-text-style]").append(block);
        showCode(block, ${JSON.stringify(CODE)}.replace("// the end", "// the end of " + n));
      }
      const img = el.querySelector`);
};

test("Select all brings long code in complete", async ({ open }) => {
  const page = await open(await chatWithCode(), CHAT);
  await start(page);
  await bar(page).getByRole("button", { name: "Select all" }).click();
  await expect(bar(page)).toContainText("120 messages ticked", { timeout: 25_000 });
  await expect(bar(page)).toContainText("That is the whole chat.");
  const zip = unzipSync((await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click())).bytes);
  const text = strFromU8(zip["Rain-garden-plan.md"]!);
  expect(headings(text)).toHaveLength(120);
  const blocks = [...text.matchAll(/```javascript\n([\s\S]*?)\n```/g)].map((m) => m[1]);
  expect(blocks).toEqual([20, 58].map((n) => CODE.replace("// the end", `// the end of ${n}`)));
});

test("a ticked message with long code is completed when saving", async ({ open }) => {
  const page = await open(await withCode(signedInChat), CHAT);
  await openCard(page);
  await page.getByRole("button", { name: "Choose several messages" }).click();
  await expect(bar(page)).toContainText("2 messages ticked");
  const before = await place(page);
  const saving = saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click(), 15_000);
  await expect(bar(page)).toContainText("Loading long code. Esc stops it.");
  await shot(page, "code-loading");
  expect(codeIn(strFromU8((await saving).bytes))).toBe(CODE);
  expect(Math.abs(await place(page) - before)).toBeLessThan(3);
});
