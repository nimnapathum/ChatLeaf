import { strFromU8, unzipSync } from "fflate";
import type { Page } from "@playwright/test";
import { expect, saveButton as save, saved, shot, test } from "./support/chrome";

const point = async (page: Page, id: string) => {
  await page.locator(`#${id}`).scrollIntoViewIfNeeded();
  await page.locator(`#${id} [data-assistant-markdown-root]`).hover({ position: { x: 20, y: 10 } });
};

test("saves an answer with its question and pictures", async ({ open }) => {
  const page = await open();
  await expect(save(page)).toBeHidden();
  await point(page, "a2");
  await save(page).click();
  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  expect(file.name).toBe("Rain-tank-size.zip");
  const zip = unzipSync(file.bytes);
  expect(Object.keys(zip)).toEqual(["Rain-tank-size.md", "images/01-tank-diagram.png", "images/02-picture.svg"]);
  expect([...zip["images/01-tank-diagram.png"]!.slice(1, 4)]).toEqual([80, 78, 71]); // "PNG"
  expect(strFromU8(zip["images/02-picture.svg"]!)).not.toMatch(/script|onload/);
  const text = strFromU8(zip["Rain-tank-size.md"]!);
  expect(text).toContain("**You:**\n\nCompare them");
  expect(text).toContain("![tank diagram.png](images/01-tank-diagram.png)");
  expect(text).toContain("**Short answer:** plastic is *cheaper*. ([example.org](https://example.org/))");
  await expect(page.getByRole("status").last()).toHaveText("Saved Rain-tank-size.zipIt holds the text and 2 pictures. Find it in your downloads.");
});

test("moves to another answer after saving", async ({ open }) => {
  const page = await open();
  await point(page, "a1");
  await save(page).click();
  await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  await point(page, "a3");
  await expect.poll(async () => {
    const [button, answer] = await Promise.all([save(page).boundingBox(), page.locator("#a3").boundingBox()]);
    return button && answer ? Math.abs(button.y - answer.y) : Infinity;
  }).toBeLessThan(45);
});

test("works with the keyboard alone", async ({ open }) => {
  const page = await open();
  await page.keyboard.press("Alt+Shift+KeyS");
  await expect(page.getByRole("dialog", { name: "Save this answer" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Preview PDF" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Save Markdown" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").last()).toContainText("Copied as Markdown1 picture left out.");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("V=A\\cdot R\\cdot C");
  expect(text).toContain("*(Picture not included: Uploaded an image)*");
  await expect(save(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(save(page)).not.toBeFocused();
});

test("says when the question is not loaded, and saves without it", async ({ open }) => {
  const page = await open();
  await point(page, "a3");
  await save(page).click();
  await expect(page.getByRole("dialog")).toContainText("Your question is not loaded on the page.");
  await expect(page.getByRole("switch")).toBeHidden();
  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  expect(file.name).toBe("Rain-tank-size.md");
  expect(strFromU8(file.bytes)).not.toContain("You:");
});

test("says when a picture cannot be read, and marks it in the file", async ({ open }) => {
  const page = await open();
  await page.evaluate(() => { document.querySelector<HTMLImageElement>("#a2 img")!.src = "blob:https://chatgpt.com/gone"; });
  await point(page, "a2");
  await save(page).click();
  await page.getByRole("button", { name: "Save Markdown" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("1 picture could not be saved");
  const file = await saved(page, () => page.getByRole("button", { name: "Save without it" }).click());
  expect(strFromU8(unzipSync(file.bytes)["Rain-tank-size.md"]!)).toContain("*(Picture not included: tank diagram.png)*");
});

test("does not offer an answer that is still being written", async ({ open }) => {
  const page = await open();
  await point(page, "a4");
  await page.waitForTimeout(150);
  await expect(save(page)).toBeHidden();
});

test("says when the page has changed", async ({ open }) => {
  const page = await open("<title>Chat</title><main><p>Something new</p></main>");
  await page.waitForTimeout(3000); // until then, the chat may still be loading
  await page.keyboard.press("Alt+Shift+KeyS");
  await expect(page.getByRole("alertdialog")).toContainText("ChatLeaf cannot read this ChatGPT page yet");
  await page.getByRole("button", { name: "Copy page details" }).click();
  await expect(page.getByText("Copied the page details")).toBeVisible();
  const details = await page.evaluate(() => navigator.clipboard.readText());
  expect(details).toContain("main");
  expect(details).not.toContain("Something new");
});

test("leaves the page itself untouched", async ({ open }) => {
  const page = await open();
  const before = await page.locator("main").innerHTML();
  await point(page, "a1");
  await save(page).click();
  expect(await page.locator("main").innerHTML()).toBe(before);
});

test("reads the markup that other export tools describe", async ({ open }) => {
  const page = await open(`<title>Old</title><main style="margin:100px"><section data-turn="user"><div data-message-author-role="user"><div class="whitespace-pre-wrap">Hello?</div></div></section>
    <section data-turn="assistant"><div data-message-author-role="assistant"><div class="markdown prose"><p>Hi <strong>there</strong></p></div></div></section></main>`);
  await page.locator(".markdown").hover();
  await save(page).click();
  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  expect(strFromU8(file.bytes)).toContain("**You:**\n\nHello?\n\n---\n\n**ChatGPT:**\n\nHi **there**");
});
