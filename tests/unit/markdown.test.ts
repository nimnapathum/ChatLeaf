import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chatgpt } from "../../src/adapters/chatgpt";
import { describePage } from "../../src/core/describe-page";
import type { ExportDoc } from "../../src/core/export-doc";
import { toMarkdown } from "../../src/core/markdown";
import { cleanSvg, collectPictures, fileName, pictureName } from "../../src/core/pictures";
import { unzipSync, strFromU8 } from "fflate";
import { markdownFile } from "../../src/core/save";

const page = readFileSync("tests/fixtures/chat.html", "utf8");
const load = (html: string) => {
  document.documentElement.innerHTML = new DOMParser().parseFromString(html, "text/html").documentElement.innerHTML;
  document.querySelectorAll("[data-test-p]").forEach((div) => {
    const p = document.createElement("p");
    p.append(...div.childNodes);
    div.replaceWith(p);
  });
  document.querySelectorAll<HTMLImageElement>("[data-test-blob]").forEach((img) => (img.src = "blob:https://chatgpt.com/test"));
};
const doc = (...ids: string[]): ExportDoc => ({
  title: "Rain tank size", sourceName: "ChatGPT", sourceUrl: "https://chatgpt.com/share/x", exportedAt: new Date(2026, 11, 31), assets: [], linked: {},
  sections: chatgpt.listSections().filter((s) => ids.includes(s.id)).map((s) => chatgpt.readSection(s).section),
});
const text = (...ids: string[]) => toMarkdown(doc(...ids), (id) => `images/${id}.png`);
const answer = (html: string) => {
  load(`<ol><li data-message-role="assistant" id="t"><div data-assistant-markdown-root>${html}</div></li></ol>`);
  return text("t").split("\n---\n")[1]!.trim();
};

describe("the ChatGPT adapter", () => {
  beforeEach(() => load(page));

  it("lists messages, and knows which are loaded or unfinished", () => {
    expect(chatgpt.listSections().map((s) => [s.id, s.kind, s.loaded, s.writing])).toEqual([
      ["q1", "prompt", true, false], ["a1", "answer", true, false], ["q2", "prompt", true, false], ["a2", "answer", true, false],
      ["q3", "prompt", false, false], ["a3", "answer", true, false], ["q4", "prompt", true, false], ["a4", "answer", true, true],
    ]);
  });

  it("writes the older answer markup", () => {
    expect(text("q1", "a1")).toMatchInlineSnapshot(`
      "# Rain tank size

      Saved from [ChatGPT](https://chatgpt.com/share/x) on 31 December 2026

      ---

      **You:**

      ![Uploaded an image](images/q1-1.png)

      How big should my tank be?  
      Use \\*simple\\* words.

      Four people live here.

      ---

      **ChatGPT:**

      A tank of about **8,000 litres** is *enough*. It costs \\$300 to \\$500, and x < y \\&amp; z.

      ### How much

      Use $A=90$ here:

      $$
      V=A\\cdot R\\cdot C
      $$

      | Month | Rain |
      | --- | --- |
      | January | \`a\\|b\` |
      | May | $\\vert x\\vert $ |

      3. Third
         - Deeper
      4. Fourth

      \`\`\`python
      roof = 90
      if roof:
          print("\`\`\`")
      \`\`\`

      > Treat it first.

      See [this guide](https://example.org/tanks) or bad link.
      "
    `);
  });

  it("writes the newer answer markup", () => {
    expect(text("a2")).toMatchInlineSnapshot(`
      "# Rain tank size

      Saved from [ChatGPT](https://chatgpt.com/share/x) on 31 December 2026

      ---

      ![tank diagram.png](images/a2-1.png)

      **Short answer:** plastic is *cheaper*. ([example.org](https://example.org/))

      ## Compared

      | Kind | Rust |
      | --- | --- |
      | Plastic | ✓ |

      ### Weight

      When full

      Water **8 tonnes**

      - **Light:** keep it out.
      - Lid

      $$
      m=\\rho V
      $$

      ![Picture](images/a2-2.png)
      "
    `);
  });

  it("lets nothing unsafe through", () => {
    const html = doc("a1", "a2").sections.map((s) => s.html).join("");
    expect(html).not.toMatch(/script|onclick|onload|javascript:|style=|class=/i);
  });

  it("falls back to the markup used before late 2026", () => {
    load(`<div data-message-author-role="user" data-message-id="u"><div class="whitespace-pre-wrap">Hi</div></div><div data-message-author-role="assistant" data-message-id="v"><div class="markdown"><p>Hello</p></div></div>`);
    expect(text("u", "v")).toContain("**You:**\n\nHi\n\n---\n\n**ChatGPT:**\n\nHello");
  });
});

describe("difficult text", () => {
  it.each([
    ["HTML shown as text", "<p>Use &lt;div&gt; and &amp;nbsp;</p>", "Use \\<div> and \\&nbsp;"],
    ["a table without a header", "<table><tr><td>a</td><td>b</td></tr></table>", "|  |  |\n| --- | --- |\n| a | b |"],
    ["a list inside a cell", "<table><tr><th>a</th></tr><tr><td><ul><li>x</li><li>y</li></ul></td></tr></table>", "| a |\n| --- |\n| • x<br>• y |"],
    ["code with a fence in it", "<pre><code>```js\nx\n```</code></pre>", "````\n```js\nx\n```\n````"],
    ["a list item with code", "<ul><li><p>a</p><pre><code>x\n\ny</code></pre></li></ul>", "- a\n\n  ```\n  x\n\n  y\n  ```"],
    ["dollar signs beside equations", '<p>$5 <math><annotation encoding="application/x-tex">x</annotation></math></p>', "\\$5 $x$"],
    ["an equation inside a paragraph", '<p>so <math display="block"><annotation encoding="application/x-tex">x</annotation></math> then</p>', "so\n\n$$\nx\n$$\n\nthen"],
    ["a numbered heading", "<h2>1. First</h2>", "## 1. First"],
    ["a caption after a picture", '<div><img src="https://x.org/a.png" alt="A"><span>Side view</span></div>', "![A](images/t-1.png)\n\nSide view"],
    ["text that looks like Markdown", "<p>1. not a list</p><p># not a heading</p>", "1\\. not a list\n\n\\# not a heading"],
  ])("%s", (_name, html, expected) => expect(answer(html)).toBe(expected));
});

describe("page details", () => {
  it("describe the structure and leave out everything personal", () => {
    load(page);
    document.querySelector("#a1")!.setAttribute("data-owner", "nimal@example.org");
    const details = describePage(chatgpt.listSections().map((s) => s.element));
    expect(details).toContain('data-message-role="assistant"');
    expect(details).toContain("data-owner");
    expect(details).not.toMatch(/nimal|tank|litres|Uploaded|example\.org|blob:/i);
  });

  it("reach messages that are deep inside an unknown page", () => {
    const deep = "<div>".repeat(40);
    load(`<main><div data-chatgpt-conversation-selection-target>${deep}<section data-kind="assistant" data-owner="nimal" aria-label="Nimal's chat"><h4 aria-label="ChatGPT said:"></h4><p>Secret <b>words</b></p><p>Secret <b>again</b></p><img alt="secret.png" src="blob:https://chatgpt.com/1"></section></div></main>`);
    const details = describePage([]);
    expect(details).toContain('section data-kind="assistant" data-owner=? aria-label');
    expect(details).toContain('h4 aria-label="ChatGPT said:"');
    expect(details).toContain("b [text: bold]");
    expect(details).toContain("(1 more the same as those above)");
    expect(details).toContain("img alt src=blob");
    expect(details).not.toMatch(/secret|nimal|words/i);
  });
});

describe("files", () => {
  it("links to a picture elsewhere, but reports one that only opens while signed in", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("refused")));
    const elsewhere = { id: "a", src: "https://garden.example/a.png", alt: "" }, own = { id: "b", src: `${location.origin}/files/b`, alt: "" };
    expect(await collectPictures([elsewhere, own])).toEqual({ assets: [], linked: { a: elsewhere.src }, failed: [own] });
    vi.unstubAllGlobals();
  });
  it("makes safe names in any language", () => {
    expect(fileName('Tank / size: "90%"?')).toBe("Tank-size-90");
    expect(fileName("වැසි ජල ටැංකිය")).toBe("වැසි-ජල-ටැංකිය");
    expect(fileName("../../etc")).toBe("etc");
    expect(fileName("Aux")).toBe("Aux-chat"); // a name that Windows refuses
    expect(fileName("com1")).toBe("com1-chat");
    expect(fileName("Console")).toBe("Console");
    expect(pictureName(2, "tank diagram.png", "webp")).toBe("02-tank-diagram.webp");
  });
  it("packs pictures into a zip that the text points at", async () => {
    load(page);
    const d = doc("a2");
    const id = /data-asset="([^"]+)"/.exec(d.sections[0]!.html)![1]!;
    d.assets = [{ id, name: "01-tank.png", type: "image/png", data: new Uint8Array([1, 2]) }];
    const file = markdownFile(d);
    expect(file.name).toBe("Rain-tank-size.zip");
    const reader = new FileReader();
    const bytes = await new Promise<ArrayBuffer>((done) => { reader.onload = () => done(reader.result as ArrayBuffer); reader.readAsArrayBuffer(file.blob); });
    const zip = unzipSync(new Uint8Array(bytes));
    expect(Object.keys(zip)).toEqual(["Rain-tank-size.md", "images/01-tank.png"]);
    expect(strFromU8(zip["Rain-tank-size.md"]!)).toContain("(images/01-tank.png)");
  });
  it("cleans drawings and makes white lines dark", () => {
    const svg = cleanSvg('<svg xmlns="http://www.w3.org/2000/svg" style="color:rgb(255, 255, 255)" onload="x()"><script>x</script><a href="javascript:x"><rect/></a></svg>')!;
    expect(svg).not.toMatch(/script|onload/);
    expect(svg).toContain("#1d2225");
    expect(cleanSvg("not a drawing")).toBeUndefined();
  });
});
