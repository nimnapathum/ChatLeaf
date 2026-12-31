import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { test as base, chromium, expect, type BrowserContext, type Page } from "@playwright/test";

export const sharedChat = readFileSync("tests/fixtures/chat.html", "utf8");
export const geminiChat = readFileSync("tests/fixtures/gemini.html", "utf8");
export const claudeChat = readFileSync("tests/fixtures/claude.html", "utf8");
export const signedInChat = readFileSync("tests/fixtures/signed-in.html", "utf8");

export const article = readFileSync("tests/fixtures/article.html", "utf8");
export const SITE = "https://garden.example/dig?utm_source=letter&id=7#place";
/** The strictest protection that a website can turn on. */
export const STRICT = { "content-security-policy": "default-src 'none'; img-src 'self' data:; style-src 'nonce-test'; script-src 'nonce-test'; frame-src *; require-trusted-types-for 'script'" };

/** The browser protection that Google's pages turn on. */
const GOOGLE = { "content-security-policy": "require-trusted-types-for 'script'" };

/** Opens the invented chat at a chatgpt.com address, or at the full address given, in Chrome, with the built extension loaded. No request leaves the computer. */
export const test = base.extend<{ page: Page; open: (html?: string, path?: string) => Promise<Page>; popup: () => Promise<Page>; site: (html?: string, url?: string) => Promise<Page>; toolbar: (page: Page, shot?: string) => Promise<{ text: string; press: (name: string) => Promise<void> }>; extensionId: { id: string; context?: BrowserContext } }>({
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
  /** A page of an ordinary website, where ChatLeaf does not run by itself. */
  site: async ({ open: _open, extensionId }, use) => {
    await use(async (html = article, url = SITE) => {
      const context = extensionId.context!;
      const painter = await context.newPage();
      await context.route(/^https:\/\/(garden|video)\.example\//, async (r) => {
        const name = new URL(r.request().url()).pathname;
        if (name === "/broken.png") return r.fulfill({ status: 404 });
        if (!name.endsWith(".png")) return r.fulfill({ contentType: "text/html", body: html, headers: STRICT });
        const small = /leaf|arrow/.test(name);
        const data = await painter.evaluate(([w, h, colour]) => {
          const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d")!;
          x.fillStyle = colour as string; x.fillRect(0, 0, w as number, h as number); x.fillStyle = "#37604a"; x.fillRect(0, (h as number) * 0.6, w as number, h as number);
          return c.toDataURL().split(",")[1]!;
        }, [small ? 20 : 700, small ? 20 : 300, name === "/hero.png" ? "#bcd9e4" : "#d9c9a4"]);
        return r.fulfill({ contentType: "image/png", body: Buffer.from(data, "base64") });
      });
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://garden.example" });
      const page = await context.newPage();
      await page.goto(url);
      return page;
    });
  },
  /** Presses ChatLeaf's real toolbar button on a page, which also gives ChatLeaf its permission for that page. */
  toolbar: async ({ extensionId }, use) => {
    await use(async (page, picture) => {
      const session = await extensionId.context!.browser()!.newBrowserCDPSession();
      const send = session.send.bind(session) as (method: string, params?: object) => Promise<any>;
      await page.bringToFront();
      const { targetInfos } = await send("Target.getTargets", { filter: [{ type: "tab" }] });
      await send("Extensions.triggerAction", { id: extensionId.id, targetId: targetInfos.find((t: any) => t.url === page.url()).targetId });
      const find = async () => (await send("Target.getTargets")).targetInfos.find((t: any) => t.url.endsWith("/popup.html"));
      await expect.poll(find).toBeTruthy();
      const { sessionId } = await send("Target.attachToTarget", { targetId: (await find()).targetId, flatten: false });
      let count = 0;
      const ask = (method: string, params: object) => new Promise<any>((done) => {
        const id = ++count;
        session.on("Target.receivedMessageFromTarget", (m) => { const reply = JSON.parse(m.message); if (reply.id === id) done(reply.result); });
        void send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method, params }) });
      });
      const run = async (expression: string) => (await ask("Runtime.evaluate", { expression, returnByValue: true, userGesture: true })).result.value;
      await expect.poll(() => run("document.querySelector('#state h2').textContent")).toBeTruthy();
      if (picture && process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${picture}.png`, Buffer.from((await ask("Page.captureScreenshot", {})).data, "base64"));
      return {
        text: await run("document.body.innerText"),
        press: async (name) => { await run(`[...document.querySelectorAll("button")].find((b) => b.textContent === ${JSON.stringify(name)} && !b.hidden).click()`); },
      };
    });
  },
  open: async ({ extensionId }, use) => {
    const context = await chromium.launchPersistentContext("", {
      ...(process.env.CHROME ? { executablePath: process.env.CHROME, chromiumSandbox: false } : { channel: "chrome" }), headless: true, viewport: { width: 1200, height: 800 }, acceptDownloads: true,
      ignoreDefaultArgs: ["--disable-extensions", "--hide-scrollbars"], // Windows and Linux have scroll bars that take room
      args: ["--enable-unsafe-extension-debugging", "--host-resolver-rules=MAP * ~NOTFOUND", ...(process.env.SCALE ? [`--force-device-scale-factor=${process.env.SCALE}`] : [])],
      ...(process.env.SCALE && { deviceScaleFactor: Number(process.env.SCALE) }), // Windows often shows everything at 125% or 150%
    });
    const session = await context.browser()!.newBrowserCDPSession();
    const { id } = (await session.send("Extensions.loadUnpacked" as never, { path: resolve("dist/chrome-mv3") } as never)) as { id: string };
    Object.assign(extensionId, { id, context });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://chatgpt.com" });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://gemini.google.com" });
    await use(async (html = sharedChat, path = "/share/test") => {
      await context.route(/^https?:/, (r) => (/^https:\/\/(chatgpt\.com|gemini\.google\.com|claude\.ai)\//.test(r.request().url()) && r.request().resourceType() === "document" ? r.fulfill({ contentType: "text/html", body: html, headers: r.request().url().includes("google") ? GOOGLE : {} }) : r.abort()));
      const page = await context.newPage();
      await page.goto(new URL(path, "https://chatgpt.com").href);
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
