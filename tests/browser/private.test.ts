import { resolve } from "node:path";
import { expect, signedInChat, test } from "./support/chrome";
import { CHAT } from "./support/preview-page";

test("works in a private window, where the binder is off", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  const session = await page.context().browser()!.newBrowserCDPSession();
  const send = session.send.bind(session) as (method: string, params?: object) => Promise<any>;
  await send("Extensions.loadUnpacked", { path: resolve("dist/chrome-mv3"), enableInIncognito: true });
  // Playwright cannot follow extensions into a private window, so this one is steered by hand.
  const { browserContextId } = await send("Target.createBrowserContext");
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: false });
  let last = 0;
  const ask = (method: string, params: object = {}) => new Promise<any>((done) => {
    const id = ++last;
    const hear = ({ message }: { message: string }) => {
      const reply = JSON.parse(message);
      if (reply.id !== id) return;
      session.off("Target.receivedMessageFromTarget", hear);
      done(reply.result);
    };
    session.on("Target.receivedMessageFromTarget", hear);
    void send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method, params }) });
  });
  session.on("Target.receivedMessageFromTarget", ({ message }) => {
    const { method, params } = JSON.parse(message);
    if (method === "Fetch.requestPaused") void ask("Fetch.fulfillRequest", { requestId: params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "text/html" }], body: Buffer.from(signedInChat).toString("base64") });
  });
  const run = async (expression: string) => (await ask("Runtime.evaluate", { expression, returnByValue: true, userGesture: true })).result?.value;
  const answer = `document.querySelector('[data-turn-key="t1"] [data-markdown-text-style]')`;
  const button = (name: string) => `[...document.querySelector("chatleaf-ui").shadowRoot.querySelectorAll("button")].find((b) => b.textContent.trim() === "${name}" && b.checkVisibility())`;
  const press = async (name: string) => {
    await expect.poll(() => run(`!!${button(name)}`)).toBe(true);
    await run(`${button(name)}.click()`);
  };
  const save = async () => {
    await run(`${answer}.scrollIntoView()`);
    for (const x of [500, 520]) await ask("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: 300 });
    await press("Save");
  };
  await ask("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await ask("Fetch.enable", { patterns: [{ urlPattern: "https://chatgpt.com/*" }] });
  await ask("Page.navigate", { url: `https://chatgpt.com${CHAT}` });
  await expect.poll(() => run("!!document.querySelector('chatleaf-ui')")).toBe(true);

  await save();
  await press("Add to binder");
  await expect.poll(() => run("document.querySelector('chatleaf-ui').shadowRoot.querySelector('.message').textContent"), { timeout: 8_000 }).toContain("The binder is off in private windows");
  await press("Close");
  await save();
  await press("Preview PDF");
  // The preview opens in the private window, and gets its document: its title is the chat's.
  await expect.poll(async () => (await send("Target.getTargets")).targetInfos.filter((t: any) => t.url.includes("/preview.html")).map((t: any) => [t.title, t.browserContextId === browserContextId]), { timeout: 8_000 }).toEqual([["Rain garden plan", true]]);
});
