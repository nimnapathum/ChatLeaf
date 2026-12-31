import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test as base, expect } from "@playwright/test";
import { Marionette } from "./marionette";

const STRICT = "default-src 'none'; img-src 'self' data:; style-src 'nonce-test'; script-src 'nonce-test'; frame-src *; require-trusted-types-for 'script'";
const PICTURE = readFileSync("public/icon/128.png");
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Real Firefox with the built extension, and a local server that answers as chatgpt.com, claude.ai and gemini.google.com. No request leaves the computer. */
export class Firefox {
  constructor(private driver: Marionette, private serve: (html: string) => void, private downloads: string) {}

  async open(html: string, path = "/c/00000000-0000-0000-0000-000000000000") {
    await this.visit(html, path);
    await this.until(() => !!document.querySelector("chatleaf-ui"));
  }

  /** Opens a page without waiting for ChatLeaf, which does not run by itself on an ordinary website. */
  async visit(html: string, path: string) {
    this.serve(html);
    await this.driver.send("WebDriver:Navigate", { url: new URL(path, "https://chatgpt.com").href });
  }

  /** Goes on in a new private window, where ChatLeaf is allowed to run. */
  async goPrivate() {
    await this.driver.chrome(`const done = arguments[arguments.length - 1];
      (async () => {
        const { ExtensionPermissions } = ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
        const addon = (await AddonManager.getAddonsByTypes(["extension"])).find((a) => a.name === "ChatLeaf");
        await ExtensionPermissions.add(addon.id, { permissions: ["internal:privateBrowsingAllowed"], origins: [] }, WebExtensionPolicy.getByID(addon.id).extension);
        await addon.reload();
      })().then(() => done(), (e) => done(String(e)));`, []).then((e) => { if (e) throw new Error(e); });
    const { handle } = await this.driver.send("WebDriver:NewWindow", { type: "window", focus: true, private: true });
    await this.driver.send("WebDriver:SwitchToWindow", { handle, focus: true });
  }

  /** Presses ChatLeaf's real toolbar button, and then a button in its window. */
  async toolbar(button: string) {
    const result = await this.driver.chrome(`
      const [button, done] = arguments;
      (async () => {
        const window = Services.wm.getMostRecentWindow("navigator:browser");
        const { extension } = WebExtensionPolicy.getByID("{26eeb59b-b5e3-45a9-b0dd-55c4008a8bae}");
        extension.apiManager.global.browserActionFor(extension).triggerAction(window);
        for (let i = 0; i < 50; i++) {
          await new Promise((r) => window.setTimeout(r, 100));
          const view = [...window.document.querySelectorAll("browser.webextension-popup-browser")].at(-1);
          if (!view?.messageManager) continue;
          const words = await new Promise((r) => {
            view.messageManager.addMessageListener("chatleaf-test", function heard(m) { view.messageManager.removeMessageListener("chatleaf-test", heard); r(m.data); });
            view.messageManager.loadFrameScript("data:,(" + encodeURIComponent(((name) => {
              const b = [...content.document.querySelectorAll("button")].find((b) => b.textContent === name && !b.hidden);
              sendAsyncMessage("chatleaf-test", b ? content.document.body.innerText : "");
              if (b) b.click();
            }).toString()) + ")(" + encodeURIComponent(JSON.stringify(button)) + ")", false);
            window.setTimeout(() => r(""), 1000);
          });
          if (words) return words;
        }
        return "no such button";
      })().then(done, (e) => done("error: " + e));`, [button]);
    expect(result).toContain(button);
    await this.until(() => !!document.querySelector("chatleaf-ui"));
  }

  run: Marionette["run"] = (script: any, argument?: any) => this.driver.run(script, argument);
  until = (script: () => boolean, timeout?: number) => this.driver.until(script, timeout);
  tab = (address: string) => this.driver.tab(address);
  pdf = () => this.driver.pdf(21, 29.7);

  private async mouse(points: { x: number; y: number }[], click = false) {
    await this.driver.send("WebDriver:PerformActions", { actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions: [
      ...points.map(({ x, y }) => ({ type: "pointerMove", x: Math.round(x), y: Math.round(y), duration: 30 })),
      ...(click ? [{ type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }] : []),
    ] }] });
  }

  /** Points at an answer, so that Save shows. */
  async point(turn: string) {
    const { x, y } = await this.run((t: string) => {
      const el = [...document.querySelectorAll(`[data-turn-key="${t}"] [data-markdown-text-style], #${t} .markdown, [data-testid="${t === "claude" ? "assistant-message" : ""}"] [data-reply-words]`)].at(-1)!;
      el.scrollIntoView({ block: "start" });
      document.querySelector("[data-app-action-timeline-scroll], .chat-history, [data-autoscroll-container]")!.scrollTop -= 120;
      const box = el.getBoundingClientRect();
      return { x: box.x, y: box.y };
    }, turn);
    await this.mouse([{ x: x + 5, y: y + 5 }, { x: x + 12, y: y + 12 }]);
  }

  /** Presses a button of ChatLeaf by its words or its label. */
  async press(name: string) {
    for (let i = 0; i < 40; i++, await pause(100)) {
      const at = await this.run((n: string) => {
        const buttons = [...document.querySelector("chatleaf-ui")!.shadowRoot!.querySelectorAll<HTMLElement>("button")];
        const button = buttons.find((b) => b.checkVisibility() && (b.getAttribute("aria-label") ?? b.textContent!.trim()) === n);
        if (!button) return null;
        const { x, y, width, height } = button.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      }, name);
      if (at) return this.mouse([at], true);
    }
    throw new Error(`No button "${name}"`);
  }

  click = (x: number, y: number) => this.mouse([{ x, y }], true);
  type = (keys: string) => this.driver.send("WebDriver:PerformActions", { actions: [{ type: "key", id: "keys", actions: [...keys].flatMap((value) => [{ type: "keyDown", value }, { type: "keyUp", value }]) }] });

  /** Alt+Shift+S */
  shortcut = () => this.driver.send("WebDriver:PerformActions", { actions: [{ type: "key", id: "keys", actions: [
    ...["\uE00A", "\uE008", "S"].map((value) => ({ type: "keyDown", value })),
    ...["S", "\uE008", "\uE00A"].map((value) => ({ type: "keyUp", value })),
  ] }] });

  words = (selector: string) => this.run((s: string) => [...document.querySelector("chatleaf-ui")!.shadowRoot!.querySelectorAll(s)].filter((el) => el.checkVisibility()).map((el) => el.textContent ?? "").join(" "), selector);

  async downloaded(): Promise<{ name: string; bytes: Uint8Array }> {
    const find = () => readdirSync(this.downloads).find((f) => /\.(md|zip)$/.test(f));
    await expect.poll(() => { const name = find(); return name ? readFileSync(join(this.downloads, name)).length : 0; }, { timeout: 10_000 }).toBeGreaterThan(0);
    return { name: find()!, bytes: new Uint8Array(readFileSync(join(this.downloads, find()!))) };
  }

  async shot(name: string) {
    if (!process.env.SHOTS) return;
    await pause(300);
    writeFileSync(`${process.env.SHOTS}/${name}.png`, await this.driver.screenshot());
  }
}

export const test = base.extend<{ firefox: Firefox }>({
  firefox: async ({}, use) => {
    const folder = mkdtempSync(join(tmpdir(), "chatleaf-"));
    const [profile, downloads, key, cert] = ["profile", "downloads", "key.pem", "cert.pem"].map((n) => join(folder, n)) as [string, string, string, string];
    mkdirSync(profile);
    mkdirSync(downloads);
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=chatgpt.com", "-addext", "subjectAltName=DNS:chatgpt.com,DNS:gemini.google.com,DNS:claude.ai,DNS:garden.example", "-keyout", key, "-out", cert], { stdio: "ignore" });
    let body = "";
    const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (asked, reply) => {
      if (asked.url?.endsWith(".png")) return void reply.writeHead(200, { "content-type": "image/png" }).end(PICTURE);
      const strict = asked.headers.host === "garden.example" && { "content-security-policy": STRICT };
      reply.writeHead(200, { ...strict, "content-type": "text/html; charset=utf-8", ...(asked.headers.host?.includes("google") && { "content-security-policy": "require-trusted-types-for 'script'" }) }).end(body);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const control = 20_000 + Math.floor(Math.random() * 20_000);
    const settings = {
      "marionette.port": control, "network.dns.localDomains": "chatgpt.com,gemini.google.com,claude.ai,garden.example", "security.cert_pinning.enforcement_level": 0, "dom.security.trusted_types.enabled": true, "network.dns.disableIPv6": true, "network.socket.forcePort": `443=${(server.address() as AddressInfo).port}`,
      "browser.download.dir": downloads, "browser.download.folderList": 2, "browser.download.useDownloadDir": true, "browser.shell.checkDefaultBrowser": false, "datareporting.policy.dataSubmissionEnabled": false,
    };
    writeFileSync(join(profile, "user.js"), Object.entries(settings).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join("\n"));
    const app = spawn(process.env.FIREFOX ?? "/Applications/Firefox.app/Contents/MacOS/firefox", ["--headless", "--marionette", "--remote-allow-system-access", "--no-remote", "--width", "1200", "--height", "880", "--profile", profile, "about:blank"], { stdio: "ignore" });
    let driver: Marionette | undefined;
    for (let i = 0; !driver && i < 100; i++) {
      await pause(200);
      driver = await Marionette.open(control).catch(() => undefined);
    }
    if (!driver) throw new Error("Firefox did not start");
    await driver.send("Addon:Install", { path: resolve("dist/firefox-mv2"), temporary: true });
    await use(new Firefox(driver, (html) => { body = html; }, downloads));
    const ended = new Promise((done) => app.once("exit", done));
    await driver.send("Marionette:Quit", { flags: ["eForceQuit"] }).catch(() => app.kill());
    await Promise.race([ended, pause(5000).then(() => app.kill("SIGKILL"))]);
    driver.close();
    server.close();
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  },
});
export { expect };
