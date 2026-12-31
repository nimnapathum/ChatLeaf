import { strFromU8, unzipSync } from "fflate";
import type { Page } from "@playwright/test";
import { expect, saveButton, saved, shot, signedInChat, test } from "./support/chrome";

const CHAT = "/c/00000000-0000-0000-0000-000000000000";
const answer = (page: Page, turn: string) => page.locator(`[data-turn-key="${turn}"] [data-markdown-text-style]`).last();
const point = async (page: Page, turn: string) => {
  await answer(page, turn).scrollIntoViewIfNeeded();
  await answer(page, turn).hover({ position: { x: 20, y: 10 } });
};

test("saves a signed-in answer with its question, upload and picture", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await point(page, "t1");
  await shot(page, "signed-in-button");
  await saveButton(page).click();
  await expect(page.getByRole("dialog")).toContainText("2 pictures and 1 table.");
  await shot(page, "signed-in-card");
  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  await expect(page.getByRole("status").last()).toContainText("Saved Rain-garden-plan.zip");
  await shot(page, "signed-in-saved");
  const zip = unzipSync(file.bytes);
  expect(Object.keys(zip)).toEqual(["Rain-garden-plan.md", "images/01-my-garden.png", "images/02-A-stone-wall-around-a-rain-garden.png"]);
  const text = strFromU8(zip["Rain-garden-plan.md"]!).split("\n---\n").slice(1).join("---");
  expect(text.trim()).toBe(`**You:**

![my garden.png](images/01-my-garden.png)

Plan a rain garden for a small yard.  
Keep it \\*cheap\\*.
---
**ChatGPT:**

![A stone wall around a rain garden](images/02-A-stone-wall-around-a-rain-garden.png)

Dig a shallow bed where water already collects.  
Keep it three metres from the house.

**Size:** about **12 square metres** suits a roof of 90.

## What to plant

| Plant | Likes |
| --- | --- |
| Sedge | Wet feet |
| Yarrow | Dry edges |

- Plant in spring.
- Mulch once a year.`);
});

test("keeps code, inline code and equations", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await point(page, "t2");
  await saveButton(page).click();
  await expect(page.getByRole("dialog")).toContainText("1 code block and 1 equation.");
  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  const text = strFromU8(file.bytes);
  expect(text).toContain("Call `range()` once per month.");
  expect(text).toContain('```python\narea = 12\nfor month in range(3):\n    print(area * month)\n\nprint("done")\n```');
  expect(text).toContain("$V=A\\cdot d$");
  expect(text).not.toMatch(/Copy|Run|Hidden thoughts|ChatGPT said|Read/);
});

test("leaves the question out when asked, and remembers it", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await point(page, "t2");
  await saveButton(page).click();
  const marks = () => page.locator("chatleaf-ui .marks").evaluate((el) => el.getBoundingClientRect().height);
  const withQuestion = await marks();
  await page.getByText("Include my question").click();
  await expect.poll(marks).toBeLessThan(withQuestion - 40);
  await shot(page, "signed-in-no-question");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await saveButton(page).click();
  await expect(page.getByRole("switch")).not.toBeChecked();
  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  expect(strFromU8(file.bytes)).not.toContain("**You:**");
});

test("does not offer an unfinished answer", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await point(page, "t3");
  await page.waitForTimeout(300);
  await expect(saveButton(page)).toBeHidden();
});

test("the toolbar window lists each answer once and opens the chosen one", async ({ open, popup }) => {
  const page = await open(signedInChat, CHAT);
  const window = await popup();
  await expect(window.getByRole("status")).toContainText("Rain garden plan");
  await expect(window.getByRole("listitem")).toHaveCount(2);
  await expect(window.getByRole("listitem").first()).toHaveText("Work out the water it holdsCall range() once per month. area = 12 for month in range(3): print(area * month) print(\"done\") The volume is V=A\\cdot d.");
  await shot(window, "popup-ready");
  await window.getByRole("button", { name: "Plan a rain garden" }).click();
  await page.bringToFront();
  await expect(page.getByRole("dialog")).toContainText("2 pictures and 1 table.");
  await expect(answer(page, "t1")).toBeInViewport();
});

test("the toolbar window explains what to do elsewhere", async ({ open, popup }) => {
  const page = await open("<title>Chat</title><main><p>Something new</p></main>", CHAT);
  const window = await popup();
  await expect(window.getByRole("status")).toContainText("ChatLeaf cannot read this chat yet", { timeout: 6_000 });
  await expect(window.getByRole("button", { name: "Copy page details" }).first()).toBeVisible();
  await shot(window, "popup-unreadable");
  await page.close();
  await window.reload();
  await expect(window.getByRole("status")).toContainText("ChatLeaf works in ChatGPT, Claude, and Gemini");
  await shot(window, "popup-elsewhere");
});

test("fits dark mode and a narrow window", async ({ open }) => {
  const page = await open(signedInChat.replace('<html lang="en">', '<html lang="en" class="dark">'), CHAT);
  await point(page, "t2");
  await saveButton(page).click();
  await shot(page, "dark-card");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 760, height: 620 });
  await point(page, "t1");
  await saveButton(page).click();
  const box = (await page.getByRole("dialog").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(760);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(620);
  await shot(page, "narrow-card");
});
