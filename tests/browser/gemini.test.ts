import { strFromU8, unzipSync } from "fflate";
import { expect, geminiChat, saveButton, saved, shot, test } from "./support/chrome";
import { bar } from "./support/long-chat";

const GEMINI = "https://gemini.google.com/app/0000000000000000";

test("saves a Gemini answer with its pictures", async ({ open }) => {
  const page = await open(geminiChat, GEMINI);
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await page.locator("#aa01 message-content .markdown").last().hover({ position: { x: 20, y: 10 } });
  await saveButton(page).click();
  await expect(page.getByText("2 pictures and 1 table")).toBeVisible();
  await shot(page, "gemini-card");
  const { name, bytes } = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  expect(name).toBe("Rain-garden-plan.zip");
  const files = unzipSync(bytes);
  expect(Object.keys(files)).toEqual(["Rain-garden-plan.md", "images/01-my-garden.png", "images/02-A-stone-wall-around-a-rain-garden.png"]);
  const text = strFromU8(files["Rain-garden-plan.md"]!);
  expect(text).toContain("**Gemini:**");
  expect(text).toContain("| **Sedge** | Wet feet |");
  expect(problems).toEqual([]);
});

test("selects a whole Gemini chat, although older messages arrive late", async ({ open }) => {
  test.setTimeout(60_000);
  const page = await open(geminiChat, `${GEMINI}?older=8`);
  await page.locator("#aa02 .markdown").hover({ position: { x: 20, y: 10 } });
  await saveButton(page).click();
  await page.getByRole("button", { name: "Choose several messages" }).click();
  await bar(page).getByRole("button", { name: "Select all" }).click();
  await expect(bar(page)).toContainText("That is the whole chat.", { timeout: 40_000 });
  await expect(bar(page)).toContainText("20 messages ticked");
  await shot(page, "gemini-bar");
  const [tab] = await Promise.all([page.context().waitForEvent("page"), bar(page).getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  await expect(tab.locator(".question").first()).toContainText("Question 1?");
  await expect(tab.locator(".katex")).toHaveCount(2);
  await expect(tab.locator("pre")).toContainText("print(area * month)");
  await tab.getByText("Work out the water it holds").scrollIntoViewIfNeeded();
  await shot(tab, "gemini-preview");
});

test("the toolbar window lists Gemini answers", async ({ open, popup }) => {
  await open(geminiChat, GEMINI);
  const window = await popup();
  await expect(window.getByRole("listitem")).toHaveCount(2);
  await expect(window.getByRole("listitem").first()).toContainText("Work out the water it holds");
  await shot(window, "gemini-popup");
});
