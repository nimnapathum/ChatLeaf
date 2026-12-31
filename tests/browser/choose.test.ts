import { strFromU8, unzipSync } from "fflate";
import type { Page } from "@playwright/test";
import { expect, saveButton, saved, sharedChat, shot, signedInChat, test } from "./support/chrome";
import { bar, CHAT, headings, longChat, start, tick } from "./support/long-chat";

const wheel = async (page: Page, by: number, until: () => Promise<boolean>) => {
  await page.mouse.move(700, 400);
  for (let i = 0; i < 500 && !(await until()); i++) {
    await page.mouse.wheel(0, by);
    await page.waitForTimeout(16);
  }
  expect(await until()).toBe(true);
};
const visible = (page: Page, name: string) => async () => (await tick(page, name).count()) > 0 && (await tick(page, name).isVisible());
test("saves messages ticked far apart, in the order of the chat", async ({ open }) => {
  test.slow(); // it scrolls through a long chat twice
  const page = await open(longChat, CHAT);
  await start(page);
  await expect(bar(page)).toContainText("2 messages ticked"); // the answer it started from, and its question
  await wheel(page, -300, visible(page, "Answer: Answer 40."));
  await tick(page, "Answer: Answer 40.").check();
  await wheel(page, -300, visible(page, "Your question: Question 2?"));
  await tick(page, "Your question: Question 2?").check();
  await expect(bar(page)).toContainText("5 messages ticked");
  expect(await page.locator("[data-turn-key]").count()).toBeLessThan(8); // the others are gone from the page

  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  const zip = unzipSync(file.bytes);
  expect(headings(strFromU8(zip["Rain-garden-plan.md"]!))).toEqual(["q2", "q40", "a40", "q60", "a60"]);
  expect(Object.keys(zip).slice(1)).toEqual(["images/01-picture-40.png", "images/02-picture-60.png"]);
  await expect(page.getByRole("status").last()).toContainText("5 messages and 2 pictures. Find it in your downloads.");
  await expect(bar(page)).toBeHidden();
});

test("Shift-click ticks everything in between, and previews it as one document", async ({ open }) => {
  const page = await open(longChat, CHAT);
  await start(page);
  await wheel(page, -300, visible(page, "Your question: Question 48?"));
  await tick(page, "Your question: Question 48?").click({ modifiers: ["Shift"] });
  await expect(bar(page)).toContainText("26 messages ticked");
  const [tab] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  await expect(tab.locator(".question")).toHaveText(Array.from({ length: 13 }, (_, i) => `Question ${48 + i}?`));
  await expect(tab.getByRole("img")).toHaveCount(2);
  await shot(tab, "choose-preview");
  await page.bringToFront();
  await expect(bar(page)).toContainText("26 messages ticked"); // still there, to change the choice
});

test("says when messages in between were never loaded, and adds them as they load", async ({ open }) => {
  const page = await open(longChat, CHAT);
  await start(page);
  await page.evaluate(() => { document.querySelector("[data-app-action-timeline-scroll]")!.scrollTop = -9000; }); // a jump, like dragging the scroll bar
  await expect(page.getByRole("checkbox", { name: /^Your question: Question 4\d/ }).first()).toBeVisible();
  const first = page.getByRole("checkbox", { name: /^Your question/ }).first();
  await first.click({ modifiers: ["Shift"] });
  await expect(bar(page)).toContainText("Some messages have not loaded yet. Scroll past them to add them.");
  await shot(page, "choose-waiting");
  await page.getByRole("button", { name: "Save Markdown" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Some messages did not load.");
  await page.getByRole("button", { name: "Cancel" }).click();
  await wheel(page, 300, visible(page, "Answer: Answer 60."));
  await expect(bar(page)).toContainText("Hold Shift and click to tick a whole stretch.");
  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  const list = headings(strFromU8(unzipSync(file.bytes)["Rain-garden-plan.md"]!));
  const from = Number(list[0]!.slice(1));
  expect(list).toEqual(Array.from({ length: 61 - from }, (_, i) => [`q${from + i}`, `a${from + i}`]).flat());
});

test("says which pictures were missed when scrolling very fast", async ({ open }) => {
  const page = await open(longChat.replace("}, 40);", "}, 60000);"), CHAT); // pictures that never arrive
  await start(page);
  await page.getByRole("button", { name: "Save Markdown" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("1 picture could not be copied.");
  const file = await saved(page, () => page.getByRole("button", { name: "Save anyway" }).click());
  expect(strFromU8(file.bytes)).toContain("*(Picture not included: picture 60)*");
});

test("ticks sit beside their messages, and unticking works", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await start(page);
  await expect(page.getByRole("checkbox", { name: "Answer: Let the stems st" })).toBeDisabled(); // still being written
  await page.locator("[data-turn-key=t2] .bubble").last().evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(tick(page, "Your question: Work out the water it holds")).toBeChecked({ checked: true });
  await shot(page, "choose-bar");
  await tick(page, "Your question: Work out the water it holds").uncheck();
  await expect(bar(page)).toContainText("1 message ticked");
  const answer = (await page.locator('[data-turn-key="t2"] [data-markdown-text-style]').last().boundingBox())!;
  const box = (await page.getByRole("checkbox", { name: /^Answer: Call range/ }).boundingBox())!;
  expect(box.x + box.width).toBeLessThan(answer.x);
  expect(answer.x - box.x).toBeLessThan(60);

  await page.getByRole("button", { name: "More options" }).click();
  await shot(page, "choose-menu");
  await page.getByRole("button", { name: "Untick all" }).click();
  await expect(bar(page)).toContainText("Tick what you want to save");
  await expect(page.getByRole("button", { name: "Preview PDF" })).toHaveAttribute("aria-disabled", "true");
});

test("Esc stops choosing, and Undo brings the ticks back", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await start(page);
  await page.keyboard.press("Escape");
  await expect(bar(page)).toBeHidden();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(bar(page)).toContainText("2 messages ticked");
  await page.keyboard.press("Escape");
  await point(page);
  await expect(saveButton(page)).toBeVisible();
});
const point = (page: Page) => page.locator('[data-turn-key="t2"] [data-markdown-text-style]').last().hover({ position: { x: 10, y: 10 } });

test("works with the keyboard", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await page.keyboard.press("Alt+Shift+KeyS");
  await page.getByRole("button", { name: "Choose several messages" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("checkbox").and(page.locator(":focus"))).toBeChecked();
  await page.keyboard.press("Space");
  await expect(page.getByRole("checkbox").and(page.locator(":focus"))).not.toBeChecked();
});

test("stops when another chat opens", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await start(page);
  await page.evaluate(() => history.pushState({}, "", "/c/another"));
  await expect(bar(page)).toBeHidden();
  await expect(page.getByText("You opened another chat.")).toBeVisible();
});

test("starts from the toolbar window, on a shared chat, in dark mode and a narrow window", async ({ open, popup }) => {
  const page = await open(sharedChat);
  const window = await popup();
  await shot(window, "popup-choose");
  await window.getByRole("button", { name: "Choose several messages" }).click();
  await page.bringToFront();
  await expect(bar(page)).toContainText("Tick what you want to save");
  await page.getByText("Compare them").scrollIntoViewIfNeeded();
  await tick(page, "Your question: Compare them").check();
  await expect(bar(page)).toContainText("1 message ticked");

  const dark = await open(signedInChat.replace('<html lang="en">', '<html lang="en" class="dark">'), CHAT);
  await start(dark);
  await shot(dark, "choose-dark");
  await dark.setViewportSize({ width: 700, height: 640 });
  await expect.poll(async () => (await bar(dark).boundingBox())!.width).toBeLessThanOrEqual(430);
  const box = (await bar(dark).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(250);
  expect(box.x + box.width).toBeLessThanOrEqual(700);
  await shot(dark, "choose-narrow");
});
