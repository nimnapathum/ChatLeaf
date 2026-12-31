import { claudeChat, expect, saveButton, shot, signedInChat, test } from "./support/chrome";
import { bar, CHAT, start } from "./support/long-chat";
import type { Page } from "@playwright/test";

const clipboard = (page: Page) => page.evaluate(async () => {
  const [item] = await navigator.clipboard.read();
  const get = async (type: string) => (item!.types.includes(type) ? (await item!.getType(type)).text() : "");
  return { html: await get("text/html"), text: await get("text/plain") };
});

test("copies an answer that keeps its formatting in Word, and is Markdown in a text editor", async ({ open }) => {
  const page = await open(claudeChat, "https://claude.ai/chat/00000000-0000-0000-0000-000000000000");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://claude.ai" });
  await page.locator('[data-testid="assistant-message"] [data-reply-words]').last().hover({ position: { x: 20, y: 10 } });
  await saveButton(page).click();
  await page.getByText("Include my question").click();
  await page.getByRole("button", { name: "Copy with formatting" }).click();
  await expect(page.getByText("Copied with formatting")).toBeVisible();
  await expect(page.getByRole("status").last()).toContainText("The equation is copied as LaTeX.");
  const { html, text } = await clipboard(page);
  expect(text).toContain("| Sedge | Wet feet |");
  // Look at it as another program would: without any style sheet of ours.
  const other = await page.context().newPage();
  await other.setContent(html.replace(/<!--(Start|End)Fragment-->/g, ""));
  await expect(other.locator("td").first()).toHaveCSS("border-top-width", "1px");
  await expect(other.locator("th").first()).toHaveCSS("font-weight", "700");
  await expect(other.locator("pre")).toHaveCSS("white-space-collapse", "preserve");
  expect(await other.locator("pre").textContent()).toBe('area = 12\nfor month in range(3):\n    print(area * month)\n\nprint("done")');
  await expect(other.getByText("$V = A \\cdot d^2$")).toBeVisible();
  // Two search pictures, and the chart as PNG.
  expect(await other.locator("img").evaluateAll((all) => all.map((i) => [(i as HTMLImageElement).src.slice(0, 16), (i as HTMLImageElement).naturalWidth > 100]))).toEqual([["data:image/png;b", true], ["data:image/png;b", true], ["data:image/png;b", true]]);
  expect(html).not.toMatch(/You:|data-asset|data-tex/);
  await shot(other, "copy-word");
});

test("copies ticked messages both ways", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await start(page);
  const more = bar(page).getByRole("button", { name: "More options" });
  await more.click();
  await shot(page, "copy-menu");
  await bar(page).getByRole("button", { name: "Copy with formatting" }).click();
  await expect(page.getByText(/Copied \d messages? with formatting/)).toBeVisible();
  expect((await clipboard(page)).html).toContain("<strong>You:</strong>");
  await more.click();
  await bar(page).getByRole("button", { name: "Copy as Markdown" }).click();
  await expect(page.getByText(/Copied \d messages? as Markdown/)).toBeVisible();
  const { html, text } = await clipboard(page);
  expect(html).toBe("");
  expect(text).toContain("**You:**");
});
