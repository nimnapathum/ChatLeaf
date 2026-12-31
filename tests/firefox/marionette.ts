import { connect, type Socket } from "node:net";

/** Firefox's own control channel. Playwright cannot load an extension in Firefox, and this can also look inside the extension's own pages. */
export class Marionette {
  private buffer = Buffer.alloc(0);
  private waiting = new Map<number, { done: (v: any) => void; failed: (e: Error) => void }>();
  private last = 0;
  private constructor(private socket: Socket) {
    socket.on("data", (data: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, data]);
      for (;;) {
        const colon = this.buffer.indexOf(58);
        const size = Number(this.buffer.subarray(0, colon).toString());
        if (colon < 0 || this.buffer.length < colon + 1 + size) return;
        const message = JSON.parse(this.buffer.subarray(colon + 1, colon + 1 + size).toString());
        this.buffer = this.buffer.subarray(colon + 1 + size);
        if (!Array.isArray(message)) continue; // the greeting
        const [, id, error, result] = message;
        const call = this.waiting.get(id);
        this.waiting.delete(id);
        if (error) call?.failed(new Error(`${error.error}: ${error.message}`));
        else call?.done(result && "value" in result ? result.value : result);
      }
    });
  }

  static async open(port: number): Promise<Marionette> {
    const socket = connect(port, "127.0.0.1");
    await new Promise<void>((done, failed) => socket.once("connect", done).once("error", failed));
    const it = new Marionette(socket);
    await it.send("WebDriver:NewSession", { acceptInsecureCerts: true });
    return it;
  }

  send(name: string, parameters: object = {}): Promise<any> {
    const text = JSON.stringify([0, ++this.last, name, parameters]);
    const answer = new Promise<any>((done, failed) => this.waiting.set(this.last, { done, failed }));
    this.socket.write(`${Buffer.byteLength(text)}:${text}`);
    return answer;
  }

  run<T>(script: () => T): Promise<T>;
  run<T, A>(script: (a: A) => T, argument: A): Promise<T>;
  run(script: (a: any) => unknown, argument?: unknown): Promise<any> {
    return this.send("WebDriver:ExecuteScript", { script: `return (${script})(arguments[0])`, args: [argument ?? null] });
  }

  /** Runs a script in Firefox's own window, where the toolbar is. The last argument it gets is a function to call when done. */
  async chrome(script: string, args: unknown[]): Promise<any> {
    await this.send("Marionette:SetContext", { value: "chrome" });
    try {
      return await this.send("WebDriver:ExecuteAsyncScript", { script, args });
    } finally {
      await this.send("Marionette:SetContext", { value: "content" });
    }
  }

  /** Goes to the tab whose address holds these words. */
  async tab(words: string, timeout = 10_000): Promise<void> {
    for (const start = Date.now(); Date.now() - start < timeout; await new Promise((r) => setTimeout(r, 200))) {
      for (const handle of await this.send("WebDriver:GetWindowHandles")) {
        await this.send("WebDriver:SwitchToWindow", { handle, focus: true });
        if (String(await this.send("WebDriver:GetCurrentURL").catch(() => "")).includes(words)) return;
      }
    }
    throw new Error(`No tab with ${words}`);
  }

  async until(script: () => boolean, timeout = 15_000): Promise<void> {
    for (const start = Date.now(); Date.now() - start < timeout; await new Promise((r) => setTimeout(r, 150))) if (await this.run(script)) return;
    throw new Error(`Never true: ${script}`);
  }

  screenshot = async () => Buffer.from(await this.send("WebDriver:TakeScreenshot", { full: false }), "base64");
  pdf = async (width: number, height: number) => Buffer.from(await this.send("WebDriver:Print", { background: true, shrinkToFit: false, page: { width, height }, margin: { top: 0, bottom: 0, left: 0, right: 0 } }), "base64");
  close = () => this.socket.destroy();
}
