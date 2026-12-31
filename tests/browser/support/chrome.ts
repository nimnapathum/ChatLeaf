import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test as base, chromium, expect, type BrowserContext, type Page } from "@playwright/test";

export const sharedChat = readFileSync("tests/fixtures/chat.html", "utf8");
export const signedInChat = readFileSync("tests/fixtures/signed-in.html", "utf8");

/** Opens the invented chat at a chatgpt.com address in Chrome, with the built extension loaded. No request leaves the computer. */
export const test = base.extend<{ page: Page; open: (html?: string, path?: string) => Promise<Page>; popup: () => Promise<Page>; extensionId: { id: string; context?: BrowserContext } }>({
  extensionId: [async ({}, use) => use({ id: "" }), { scope: "test" }],
  popup: async ({ open: _open, extensionId }, use) => {
    await use(async () => {
      const page = await extensionId.context!.newPage();
      await page.setViewportSize({ width: 360, height: 480 });
      await pointAtChat(page);
      await page.goto(`chrome-extension://${extensionId.id}/popup.html`);
      return page;
    });
  },
  open: async ({ extensionId }, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chrome", headless: true, viewport: { width: 1200, height: 800 }, acceptDownloads: true,
      ignoreDefaultArgs: ["--disable-extensions"], args: ["--enable-unsafe-extension-debugging"],
    });
    const session = await context.browser()!.newBrowserCDPSession();
    const { id } = (await session.send("Extensions.loadUnpacked" as never, { path: resolve("dist/chrome-mv3") } as never)) as { id: string };
    Object.assign(extensionId, { id, context });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://chatgpt.com" });
    await use(async (html = sharedChat, path = "/share/test") => {
      await context.route(/^https?:/, (r) => (r.request().url().startsWith("https://chatgpt.com/") && r.request().resourceType() === "document" ? r.fulfill({ contentType: "text/html", body: html }) : r.abort()));
      const page = await context.newPage();
      await page.goto(`https://chatgpt.com${path}`);
      await expect(page.locator("chatleaf-ui")).toBeAttached();
      return page;
    });
    await context.close();
  },
});

export { expect };
export const saveButton = (page: Page) => page.getByRole("button", { name: "Save", exact: true });
export const saved = async (page: Page, act: () => Promise<void>, timeout?: number) => {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout }), act()]);
  return { name: file.suggestedFilename(), bytes: new Uint8Array(readFileSync(await file.path())) };
};
export const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(250); // after the fade
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
/** The toolbar window opens as a tab here, so it is told which tab is the chat. */
const pointAtChat = (popup: Page) => popup.addInitScript(() => {
  const chrome = (globalThis as any).chrome;
  const query = chrome.tabs.query.bind(chrome.tabs);
  chrome.tabs.query = async () => {
    const tabs = await query({});
    const replies = await Promise.all(tabs.map((t: any) => chrome.tabs.sendMessage(t.id, { type: "status" }).then((r: any) => r && { ...t, id: t.id }, () => null)));
    return replies.filter(Boolean);
  };
});
