import { expect, saveButton, shot, signedInChat, test } from "./support/chrome";
import { CHAT } from "./support/long-chat";

test("says how the chat is handled, before anything is saved", async ({ open, popup }) => {
  const page = await open(signedInChat, CHAT);
  await page.locator('[data-turn-key="t2"] [data-markdown-text-style]').last().hover({ position: { x: 10, y: 10 } });
  await saveButton(page).click();
  await expect(page.getByRole("dialog").getByText("It sends your chat to no one.")).toBeInViewport();
  await expect(page.getByRole("dialog").getByText("keeps a copy in this browser until you take it out")).toBeInViewport();
  const window = await popup();
  await expect(window.getByText("It sends your chat to no one.")).toBeVisible();
  await shot(window, "popup-note");
});
