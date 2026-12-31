import { strFromU8, unzipSync } from "fflate";
import type { Page } from "@playwright/test";
import { expect, saved, shot, signedInChat, test } from "./support/chrome";
import { bar, CHAT, headings, jumpyChat, longChat, start, TURNS } from "./support/long-chat";

const button = (page: Page, name: string) => bar(page).getByRole("button", { name, exact: true });
const everything = Array.from({ length: TURNS }, (_, i) => [`q${i + 1}`, `a${i + 1}`]).flat();
const place = (page: Page) => page.evaluate(() => Math.round(document.querySelector("[data-app-action-timeline-scroll]")!.scrollTop));
const done = { timeout: 30_000 };
test.describe.configure({ timeout: 45_000 });

test("collects a whole chat that removes messages, and goes back to where you were", async ({ open }) => {
  const page = await open(longChat, CHAT);
  await page.evaluate(() => { document.querySelector("[data-app-action-timeline-scroll]")!.scrollTop = -12000; }); // start in the middle
  await page.waitForTimeout(100);
  await start(page);
  const before = await place(page);
  await button(page, "Select all").click();
  await expect(button(page, "Stop")).toBeFocused();
  await expect(bar(page)).toContainText(/Collecting messages\s*[3-9]\d so far/, done);
  await shot(page, "all-collecting");
  await page.mouse.move(700, 300);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 2000); // the reader scrolls at the same time
  await expect(bar(page)).toContainText("120 messages ticked", done);
  await expect(bar(page)).toContainText("That is the whole chat.");
  await expect(button(page, "Preview PDF")).toBeFocused();
  expect(Math.abs(await place(page) - before)).toBeLessThan(3);
  await shot(page, "all-done");

  const zip = unzipSync((await saved(page, () => button(page, "Save Markdown").click())).bytes);
  expect(headings(strFromU8(zip["Rain-garden-plan.md"]!))).toEqual(everything);
  expect(Object.keys(zip).slice(1)).toEqual([10, 20, 30, 40, 50, 60].map((n, i) => `images/0${i + 1}-picture-${n}.png`));
});

test("Stop and Esc keep what was collected", async ({ open }) => {
  const page = await open(longChat, CHAT);
  await start(page);
  const before = await place(page);
  await button(page, "Select all").click();
  await expect(bar(page)).toContainText(/[3-9]\d so far/, done);
  await button(page, "Stop").click();
  await expect(bar(page)).toContainText(/\d+ messages ticked\s*Stopped before the end/);
  await expect.poll(() => place(page)).toBe(before);
  const n = Number(/(\d+) messages/.exec((await bar(page).textContent())!)![1]);
  const zip = unzipSync((await saved(page, () => button(page, "Save Markdown").click())).bytes);
  expect(headings(strFromU8(zip["Rain-garden-plan.md"]!))).toEqual(everything.slice(-n)); // no holes

  await start(page);
  await button(page, "Select all").click();
  await expect(bar(page)).toContainText(/[1-9]\d so far/, done);
  await page.keyboard.press("Escape");
  await expect(bar(page)).toContainText("Stopped before the end"); // still choosing
  await page.keyboard.press("Escape");
  await expect(bar(page)).toBeHidden();
});

test("finds older messages that the page fetches only at the top", async ({ open }) => {
  const page = await open(longChat.replace("window.draw = () => {", `let hidden = 40, asked = false;
    window.draw = () => {
      if (hidden && !asked && scroller.scrollHeight - scroller.clientHeight + scroller.scrollTop < 5) { asked = true; setTimeout(() => { hidden -= 20; asked = false; draw(); }, 900); }`)
    .replace("heights.forEach((h, i) => { if (y + h", "const heights = all.map((h, i) => i < hidden ? 0 : h); heights.forEach((h, i) => { if (h && y + h")
    .replace("const heights = Array.from(", "const all = Array.from(")
    .replace('const total = heights.reduce((a, b) => a + b, 0);', 'const total = all.slice(hidden).reduce((a, b) => a + b, 0);')
    .replace('height:" + heights[i]', 'height:" + all[i]'), CHAT);
  await start(page);
  await button(page, "Select all").click();
  await expect(bar(page)).toContainText("120 messages ticked", done);
  const zip = unzipSync((await saved(page, () => button(page, "Save Markdown").click())).bytes);
  expect(headings(strFromU8(zip["Rain-garden-plan.md"]!))).toEqual(everything);
});

test("copes with a page that jumps to the end, loads late and changes height", async ({ open, popup }) => {
  const page = await open(jumpyChat);
  await expect(page.getByText(/^Answer \d+/).first()).toBeVisible();
  const window = await popup();
  await window.getByRole("button", { name: "Choose several messages" }).click();
  await page.bringToFront();
  await button(page, "Select all").click();
  await expect(bar(page)).toContainText(/\d+ of 100/);
  await expect(bar(page)).toContainText("100 messages ticked", done);
  await expect(bar(page)).toContainText("That is the whole chat.");
  expect(await page.evaluate(() => (window as unknown as { jumps: number }).jumps)).toBeGreaterThan(2);
  const file = await saved(page, () => button(page, "Save Markdown").click());
  expect(headings(strFromU8(file.bytes))).toEqual(Array.from({ length: 100 }, (_, i) => (i % 2 ? "a" : "q") + (i + 1)));
});

test("says so when messages never load, instead of claiming the whole chat", async ({ open, popup }) => {
  const page = await open(jumpyChat.replace("length: 100", "length: 50").replace("e.target.innerHTML = e.isIntersecting ?", "e.target.innerHTML = e.isIntersecting && n !== 21 ?"));
  await expect(page.getByText(/^Answer \d+/).first()).toBeVisible();
  const window = await popup();
  await window.getByRole("button", { name: "Choose several messages" }).click();
  await page.bringToFront();
  await button(page, "Select all").click();
  await expect(bar(page)).toContainText("49 messages ticked", done);
  await expect(bar(page)).toContainText("Some messages have not loaded yet.");
  await button(page, "Save Markdown").click();
  await expect(page.getByRole("alertdialog")).toContainText("Some messages did not load.");
});

test("leaves out an unfinished answer, and shows progress in a narrow, dark window", async ({ open }) => {
  const page = await open(signedInChat.replace('<html lang="en">', '<html lang="en" class="dark">'), CHAT);
  await start(page);
  await button(page, "Select all").click();
  await expect(bar(page)).toContainText("That is the whole chat. The answer still being written is left out.", done);
  await expect(bar(page)).toContainText("5 messages ticked");
  await page.setViewportSize({ width: 700, height: 640 });
  await shot(page, "all-narrow");
  expect((await button(page, "Select all").boundingBox())!.x).toBeGreaterThan((await bar(page).locator(".count").boundingBox())!.x + 200); // beside the count
  const close = (await button(page, "Stop choosing").boundingBox())!;
  const edge = (await bar(page).boundingBox())!;
  expect(close.x + close.width).toBeLessThanOrEqual(edge.x + edge.width);
  await button(page, "Select all").click();
  await expect(button(page, "Stop")).toBeVisible();
  await shot(page, "all-narrow-collecting");
});

test("previews all 120 messages", async ({ open }) => {
  const page = await open(longChat, CHAT);
  await start(page);
  await button(page, "Select all").click();
  await expect(bar(page)).toContainText("120 messages ticked", done);
  const [tab] = await Promise.all([page.context().waitForEvent("page"), button(page, "Preview PDF").click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 10_000 });
  await expect(tab.locator(".question")).toHaveCount(60);
  await expect(tab.getByRole("img")).toHaveCount(6);
});
