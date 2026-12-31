import type { Page } from "@playwright/test";
import { expect, saveButton, shot, signedInChat, test } from "./support/chrome";
import { bar, CHAT, longChat, start, tick } from "./support/long-chat";

/** The situations a newcomer meets, and everything done with the keyboard alone. */
const withBox = (html: string) => html.replace("</body>", '<textarea aria-label="Message" style="position:fixed;right:0;top:60px"></textarea></body>');
const box = (page: Page) => page.getByRole("textbox", { name: "Message" });
const changedPage = withBox(`<title>Chat</title><body><main><p>${"Something new ".repeat(60)}</p></main></body>`);
const firstQuestion = signedInChat.replace("</body>", `<script>
  document.querySelectorAll("[data-virtualized-turn]").forEach((t, i, all) => { if (i < all.length - 1) t.remove(); });
  document.querySelectorAll("[data-response-body],[data-markdown-text-style],[data-testid=generated-image-gallery]").forEach((a) => a.closest("[data-turn-key]") && a.remove());
</script></body>`);
const inView = (page: Page) => page.evaluate(() => {
  const el = document.querySelector("chatleaf-ui")!.shadowRoot!.activeElement;
  const y = el?.getBoundingClientRect();
  return { name: el?.getAttribute("aria-label") ?? "", seen: !!y && y.top >= 50 && y.bottom <= innerHeight };
});

test("a first question that has no answer yet is not called a broken page", async ({ open, popup }) => {
  const page = await open(firstQuestion, CHAT);
  await page.keyboard.press("Alt+Shift+KeyS");
  await expect(page.getByRole("alertdialog")).toContainText("No finished answer on screen");
  const window = await popup();
  await expect(window.getByRole("status")).toContainText("No finished answer yet");
  await shot(window, "first-waiting");
  await page.evaluate(() => { // the answer arrives
    const turn = [...document.querySelectorAll("[data-turn-key]")].at(-1)!;
    turn.insertAdjacentHTML("beforeend", '<div data-chatgpt-selection-message-id="x" data-response-body><div data-markdown-text-style="assistant-message"><p>Cut them back.</p></div></div>');
  });
  await expect(window.getByRole("listitem")).toHaveCount(1); // by itself
});

test("news nobody asked for does not take the keyboard from someone who is typing", async ({ open }) => {
  const page = await open(changedPage, CHAT);
  await box(page).focus();
  await page.waitForTimeout(8100);
  await page.mouse.move(300, 300);
  await page.mouse.move(310, 310);
  await expect(page.getByRole("alert")).toContainText("ChatLeaf cannot read this ChatGPT page yet");
  await page.keyboard.type("hello");
  await expect(box(page)).toHaveValue("hello");
});

test("a message keeps the keyboard until it is answered, then gives it back", async ({ open }) => {
  const page = await open(changedPage, CHAT);
  await page.waitForTimeout(3000);
  await box(page).focus();
  await page.keyboard.press("Alt+Shift+KeyS");
  const dialog = page.getByRole("alertdialog", { name: "ChatLeaf cannot read this ChatGPT page yet" });
  await expect(dialog.getByRole("button", { name: "Reload the page" })).toBeFocused();
  await shot(page, "first-unreadable");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Reload the page" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(box(page)).toBeFocused();
});

test("Esc gives the keyboard back to the message box", async ({ open }) => {
  const page = await open(withBox(signedInChat), CHAT);
  await box(page).focus();
  await page.keyboard.press("Alt+Shift+KeyS");
  await page.keyboard.press("Escape");
  await expect(saveButton(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeFocused();

  await page.keyboard.press("Alt+Shift+KeyS");
  await page.getByRole("button", { name: "Choose several messages" }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Undo" })).toBeFocused(); // within reach, not gone
  await page.keyboard.press("Enter");
  await expect(bar(page)).toContainText("2 messages ticked");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeFocused();
});

test("closing the bar with the mouse leaves you free to type", async ({ open }) => {
  const page = await open(withBox(signedInChat), CHAT);
  await box(page).focus();
  await page.keyboard.press("Alt+Shift+KeyS");
  await page.getByRole("button", { name: "Choose several messages" }).click();
  await page.getByRole("button", { name: "Stop choosing" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.keyboard.type("next question");
  await expect(box(page)).toHaveValue("next question");
});

test("a long chat can be ticked with the keyboard alone", async ({ open }) => {
  const page = await open(longChat, CHAT);
  await page.keyboard.press("Alt+Shift+KeyS");
  await page.getByRole("button", { name: "Choose several messages" }).focus();
  await page.keyboard.press("Enter");
  await expect(tick(page, "Answer: Answer 60.")).toBeFocused();
  // Up goes through the messages one by one, also those that were not loaded.
  for (const name of ["Your question: Question 60?", "Answer: Answer 59.", "Your question: Question 59?", "Answer: Answer 58.", "Your question: Question 58?", "Answer: Answer 57.", "Your question: Question 57?"]) {
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => inView(page)).toEqual({ name, seen: true });
  }
  await page.keyboard.press("Shift+Space");
  await expect(bar(page)).toContainText("8 messages ticked"); // 57 to 60, questions and answers
  await page.keyboard.press("ArrowDown");
  await expect(tick(page, "Answer: Answer 57.")).toBeFocused();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("PageUp");
    await page.waitForTimeout(120);
    const now = await inView(page);
    expect(now.name).toMatch(/^(Your question|Answer): /); // a neighbour takes over
    expect(now.seen).toBe(true);
  }
  await page.keyboard.press("Home");
  await expect(tick(page, "Your question: Question 1?")).toBeVisible();
  await page.keyboard.press("Alt+Shift+KeyS");
  await expect(page.getByRole("checkbox").and(page.locator(":focus"))).toHaveCount(1);
});

test("names the message where something is missing", async ({ open }) => {
  const page = await open(longChat.replace("}, 40);", "}, n === 60 ? 60000 : 40);"), CHAT);
  await start(page);
  await page.getByRole("button", { name: "Save Markdown" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("1 picture could not be copied. Scroll to the answer that starts “Answer 60.” and let it load, then try again.");
  await shot(page, "first-missing");
  await page.keyboard.press("Escape");
  await expect(bar(page)).toContainText("2 messages ticked"); // Esc answered the message, not the bar
});

test("the toolbar window helps on another website and when something is wrong", async ({ open, popup }) => {
  const page = await open(signedInChat, CHAT);
  const window = await popup();
  await expect(window.getByRole("listitem")).toHaveCount(2);
  await shot(window, "first-popup");
  await window.getByRole("button", { name: "Something wrong?" }).click();
  await expect(window.getByRole("status")).toContainText("none of your chat text");
  await shot(window, "first-wrong");
  await window.getByRole("button", { name: "Go back" }).click();
  await expect(window.getByRole("listitem")).toHaveCount(2);
  await page.close();
  await window.reload();
  await expect(window.getByRole("button", { name: "Open ChatGPT" })).toBeVisible();
  await shot(window, "first-elsewhere");
  await window.evaluate(() => { (globalThis as any).chrome.tabs.create = (tab: { url: string }) => { document.title = tab.url; return new Promise(() => {}); }; });
  await window.getByRole("button", { name: "Open ChatGPT" }).click();
  await expect(window).toHaveTitle("https://chatgpt.com/");
});
