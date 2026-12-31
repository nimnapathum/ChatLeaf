import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { gemini } from "../../src/adapters/gemini";
import { toMarkdown } from "../../src/core/markdown";

const page = readFileSync("tests/fixtures/gemini.html", "utf8");
const load = () => { document.documentElement.innerHTML = new DOMParser().parseFromString(page, "text/html").documentElement.innerHTML; };
const text = (id: string) => toMarkdown({
  title: gemini.title(), sourceName: "Gemini", sourceUrl: "https://gemini.google.com/app/x", exportedAt: new Date(2026, 11, 31), assets: [], linked: {},
  sections: gemini.listSections().filter((s) => s.id === id).map((s) => gemini.readSection(s).section),
}, (p) => `images/${p}.png`).split("\n---\n")[1]!.trim();

describe("the Gemini adapter", () => {
  beforeEach(load);

  it("lists messages, with names that stay the same", () => {
    expect(gemini.listSections().map((s) => [s.id, s.kind, s.loaded, s.writing])).toEqual([
      ["aa01-you", "prompt", true, false], ["aa01-answer", "answer", true, false], ["aa02-you", "prompt", true, false], ["aa02-answer", "answer", true, false],
    ]);
  });

  it("knows an answer that is still being written", () => {
    const last = () => gemini.listSections().at(-1)!.writing;
    document.querySelector("#aa02 .response-footer")!.classList.remove("complete");
    expect(last()).toBe(true);
    document.querySelector("#aa02 .response-footer")!.remove();
    expect(last()).toBe(false);
    document.querySelector("#aa02 .markdown")!.setAttribute("aria-busy", "true");
    expect(last()).toBe(true);
    document.querySelector("#aa02 .markdown")!.remove();
    expect(last()).toBe(true); // nothing written yet
  });

  it("keeps the lines of a question", () => {
    expect(text("aa01-you")).toBe("Plan a rain garden for a small yard.  \nKeep it \\*cheap\\*.\n\nI live in the hills.");
  });

  it("writes text, a table and a link, without Gemini's own notes", () => {
    const answer = text("aa01-answer");
    expect(answer).toContain("### What to plant\n\n| Plant | Likes |\n| --- | --- |\n| **Sedge** | Wet feet |\n| **Yarrow** | Dry edges |");
    expect(answer).toContain("Read [the garden guide](https://garden.example/guide) first.");
    expect(answer).not.toMatch(/thinking|Export|draw|Actions|Gemini said/i);
  });

  it("writes equations and code", () => {
    const answer = text("aa02-answer");
    expect(answer).toContain("The volume is $V = A \\cdot d$ for one rain.\n\n$$\nV = 12 \\times 0.2\n$$");
    expect(answer).toContain('```python\narea = 12\nfor month in range(3):\n    print(area * month)\n\nprint("done")\n```');
    expect(answer).toContain("- Plant in spring.\n- Mulch once a year.");
  });

  it("finds a title", () => {
    expect(gemini.title()).toBe("Rain garden plan");
    document.querySelector(".conversation.selected")!.remove();
    expect(gemini.title()).toBe("Plan a rain garden for a small yard.");
    document.title = "Rain plan - Google Gemini";
    expect(gemini.title()).toBe("Rain plan");
  });

  it("knows which addresses hold a chat", () => {
    const chat = (path: string) => gemini.expectsSections(new URL(path, "https://gemini.google.com"));
    expect(["/app/1f2e3d", "/u/1/app/1f2e3d", "/gem/coach/1f2e3d", "/share/1f2e3d"].map(chat)).toEqual([true, true, true, true]);
    expect(["/app", "/", "/gems/view", "/u/1/app"].map(chat)).toEqual([false, false, false, false]);
  });
});
