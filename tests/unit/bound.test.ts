import { describe, expect, it } from "vitest";
import type { Part } from "../../src/core/binder";
import { blocksOf, compose, fromHtml, groups, move, nameOfPart, OWN, sources, toHtml } from "../../src/preview/bound";
import { Edits } from "../../src/preview/edits";

const part = (id: string, html: string, more: Partial<Part> = {}): Part => ({
  id, title: `Title ${id}`, sourceName: "ChatGPT", sourceUrl: `https://chatgpt.com/c/${id}`, savedAt: "2026-12-31T10:00:00Z",
  sections: [{ id: "1", kind: "answer", html }], linked: {}, pictures: [], place: 1, ...more,
});
const none = () => undefined;
const bind = (...parts: Part[]) => ({ edits: new Edits(parts.flatMap((p) => blocksOf(p, none))), parts: new Map(parts.map((p) => [p.id, p])) });
const order = (blocks: HTMLElement[]) => [...groups(blocks).keys()];

describe("the binder", () => {
  it("moves parts, and one's own text stays on top", () => {
    const { edits } = bind(part("a", "<p>A</p>"), part("b", "<p>B</p><p>B2</p>"), part("c", "<p>C</p>"));
    edits.addFirst();
    expect(order(move(edits.blocks, "c", 0))).toEqual([OWN, "c", "a", "b"]);
    expect(order(move(edits.blocks, "a", 2))).toEqual([OWN, "b", "c", "a"]);
    expect(move(edits.blocks, "a", 2)).toHaveLength(edits.blocks.length);
  });

  it("keeps a part as it was changed, without the pictures' data", () => {
    const { edits } = bind(part("a", '<p>One</p><p><img data-asset="p1" alt="x"></p><pre><code data-language="python">a = 1</code></pre><p><span data-tex="x^2"></span></p>'));
    const blocks = fromHtml('<p>One</p><p><img data-asset="p1" alt="x"></p>', "a", () => "data:image/png;base64,AAAA");
    expect(blocks[1]!.querySelector("img")!.getAttribute("src")).toBe("data:image/png;base64,AAAA");
    expect(toHtml(blocks)).not.toContain("AAAA");
    const kept = toHtml(edits.blocks);
    expect(kept).not.toMatch(/data-p(iece|art)/);
    expect(toHtml(new Edits(fromHtml(kept, "a", none)).blocks)).toBe(kept);
  });

  it("tries a picture again that did not load once", () => {
    const html = '<p>One</p><p>See <img data-asset="p1" alt="a pond"></p>';
    const offline = fromHtml(html, "a", none);
    expect(offline[1]!.textContent).toContain("Picture not included: a pond");
    expect(fromHtml(toHtml(offline), "a", () => "data:image/png;base64,AAAA")[1]!.querySelector("img")!.alt).toBe("a pond");
    const alone = fromHtml('<img data-asset="p2" alt="">', "a", none);
    expect(toHtml(alone)).toBe('<img data-asset="p2" alt="">');
  });

  it("gives new paragraphs to the part they stand in", () => {
    const { edits } = bind(part("a", "<p>A</p>"), part("b", "<p>B</p>"));
    const piece = edits.blocks[1]!.dataset.piece!;
    edits.split(piece, document.createTextNode("A"), document.createElement("p"), false);
    expect(edits.blocks.map((b) => b.dataset.part)).toEqual(["a", "a", "a", "b", "b"]);
  });

  it("puts text under a title, never in it", () => {
    const { edits } = bind(part("a", "<p>A</p>"));
    edits.add(edits.blocks[0]!.querySelector<HTMLElement>("h2")!.dataset.piece!);
    expect(edits.blocks.map((b) => b.tagName)).toEqual(["HEADER", "P", "P"]);
    expect(edits.whole(edits.blocks[0]!.querySelector<HTMLElement>("h2")!.dataset.piece!)).toBeUndefined();
  });

  it("does not lose a part that comes in while something new is still empty", () => {
    const { edits } = bind(part("a", "<p>A</p>"));
    const added = edits.addFirst();
    edits.append(blocksOf(part("b", "<p>B</p>"), none));
    edits.drop(added);
    expect(order(edits.blocks)).toEqual(["a", "b"]);
    expect(edits.canUndo).toBe(false);
  });

  it("reads parts of one chat as one, and separates two answers", () => {
    const same = { title: "Plan", sourceUrl: "https://chatgpt.com/c/1" };
    const { edits, parts } = bind(part("a", "<p>A</p>", same), part("b", "<p>B</p>", same), part("c", "<p>C</p>", { title: "Plan" }));
    const made = compose(edits.blocks.map((b) => b.cloneNode(true) as HTMLElement), parts, true);
    expect(made.parts.map((p) => p.map((b) => b.tagName))).toEqual([["HEADER", "P", "HR", "P"], ["HEADER", "P"]]);
    expect(made.parts[0]![0]!.querySelector("p")!.textContent).toBe("ChatGPT, 31 December 2026");
    const list = sources(edits.blocks, parts)[1]!;
    expect(list.querySelectorAll("li")).toHaveLength(2);
    expect(list.querySelector("li")!.textContent).toBe("Plan. ChatGPT, saved on 31 December 2026. chatgpt.com/c/1");
  });

  it("names a part whose title was removed by its first words", () => {
    const { edits } = bind(part("a", "<p>Water<br>first</p>"));
    edits.remove(edits.blocks[0]!.querySelector<HTMLElement>("h2")!.dataset.piece!);
    expect(edits.blocks.map((b) => b.tagName)).toEqual(["P"]);
    expect(nameOfPart(edits.blocks).title).toBe("Water first");
  });
});
