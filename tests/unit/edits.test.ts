import { describe, expect, it } from "vitest";
import { Edits, nameOf } from "../../src/preview/edits";

const make = (html: string) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  return new Edits([...root.children] as HTMLElement[]);
};
/** The document without the numbers that ChatLeaf gives its pieces. */
const html = (edits: Edits) => edits.blocks.map((b) => b.outerHTML).join("").replace(/ data-piece="\d+"/g, "").replace(/ class=""/g, "");
const id = (edits: Edits, words: string) => {
  const all = edits.blocks.flatMap((b) => [b, ...b.querySelectorAll<HTMLElement>("*")]).filter((el) => el.dataset.piece);
  return all.find((el) => el.textContent!.includes(words) || el.matches(words.startsWith("<") ? words.slice(1) : "nothing"))!.dataset.piece!;
};
const typed = (words: string) => {
  const el = document.createElement("div");
  el.innerHTML = words;
  return el;
};

const LIST = '<ul><li><div class="line">Tools</div><ul><li><div class="line">Spade</div></li><li><div class="line">Rake</div></li></ul></li><li><div class="line">Plants</div></li></ul>';
const TABLE = '<table><thead><tr><th>Plant</th><th class="number">Cost</th></tr></thead><tbody><tr><td>Sedge</td><td class="number">4</td></tr></tbody></table>';

describe("removing", () => {
  it("keeps the items below an item whose words go", () => {
    const edits = make(LIST);
    edits.remove(id(edits, "Tools"));
    expect(html(edits)).toBe('<ul><li><div class="line">Spade</div></li><li><div class="line">Rake</div></li><li><div class="line">Plants</div></li></ul>');
  });
  it("leaves no empty lists, tables, quotes or questions behind", () => {
    for (const [block, piece] of [[LIST.replace(/<li><div class="line">Tools.*<\/ul><\/li>/, ""), "Plants"], ["<table><tbody><tr><td>One</td></tr></tbody></table>", "One"], ["<blockquote><p>One</p></blockquote>", "One"], ['<section class="question"><p>One</p></section>', "One"]] as const) {
      const edits = make(`<p>Before</p>${block}`);
      edits.remove(id(edits, piece));
      expect(html(edits)).toBe("<p>Before</p>");
    }
  });
  it("takes the whole table, and undo brings back exactly what was there", () => {
    const edits = make(`<p>A</p>${TABLE}<p>B</p>`);
    const before = edits.blocks;
    edits.remove(id(edits, "Sedge"), true);
    expect(html(edits)).toBe("<p>A</p><p>B</p>");
    expect(edits.undo()).toBe(1);
    expect(edits.blocks).toBe(before);
    edits.redo();
    expect(html(edits)).toBe("<p>A</p><p>B</p>");
  });
  it("can remove everything", () => {
    const edits = make("<p>A</p>");
    edits.remove(id(edits, "A"));
    expect(edits.blocks).toEqual([]);
    expect(edits.undo()).toBe(0);
  });
});

describe("changing", () => {
  it("knows when nothing changed", () => {
    const edits = make("<p>One\n  <strong>two</strong> </p>");
    expect(edits.write(id(edits, "One"), typed("One <strong>two</strong>"))).toBe(false);
    expect(edits.canUndo).toBe(false);
  });
  it("takes out what browsers leave behind", () => {
    const edits = make("<p>One</p>");
    edits.write(id(edits, "One"), typed('<span style="color:red">One</span><strong></strong>  more\nline<br>'));
    expect(html(edits)).toBe("<p>One more<br>line</p>");
  });
  it("turns empty lines into new paragraphs, but not in a list", () => {
    const edits = make(`<p>One</p>${LIST}`);
    edits.write(id(edits, "One"), typed("One\n\n \nTwo\nstill two"));
    edits.write(id(edits, "Plants"), typed("Plants\n\nand seeds"));
    expect(html(edits)).toContain("<p>One</p><p>Two<br>still two</p><ul>");
    expect(html(edits)).toContain('<li><div class="line">Plants<br><br>and seeds</div></li>');
  });
  it("colours code again and keeps its spaces", () => {
    const edits = make('<pre><code data-language="python">a = 1</code></pre>');
    edits.write(id(edits, "a = 1"), typed("if a:<br>    b = 2\n"));
    expect(edits.blocks[0]!.textContent).toBe("if a:\n    b = 2");
    expect(edits.blocks[0]!.querySelector(".hljs-keyword")!.textContent).toBe("if");
  });
  it("makes a long question a passage, and a short one a heading again", () => {
    const edits = make('<section class="question short"><p>Why?</p></section>');
    edits.write(id(edits, "Why"), typed("Why ".repeat(60)));
    expect(edits.blocks[0]!.className).toBe("question");
    edits.undo();
    expect(edits.blocks[0]!.className).toBe("question short");
  });
});

describe("adding", () => {
  it("puts an item right below, before the items inside", () => {
    const edits = make(LIST);
    const { id: added } = edits.add(id(edits, "Tools"));
    edits.write(added, typed("Gloves"), true);
    expect(html(edits)).toMatch(/^<ul><li><div class="line">Tools<\/div><\/li><li><div class="line">Gloves<\/div><ul><li><div class="line">Spade/);
  });
  it("puts a row under the heading of a table, with the same columns", () => {
    const edits = make(TABLE);
    edits.write(edits.add(id(edits, "Plant")).id, typed("Fern"), true);
    expect(html(edits)).toContain('<tbody><tr><td>Fern</td><td class="number"></td></tr><tr><td>Sedge');
    edits.undo();
    expect(edits.canUndo).toBe(false);
  });
  it("puts text after a question, not in it", () => {
    const edits = make('<section class="question"><p>Why?</p></section><p>So.</p>');
    edits.write(edits.add(id(edits, "Why")).id, typed("Note"), true);
    expect(html(edits)).toContain("</section><p>Note</p><p>So.</p>");
  });
  it("forgets a new piece without words", () => {
    const edits = make(LIST);
    const before = edits.blocks;
    edits.drop(edits.add(id(edits, "Tools")));
    expect(edits.blocks).toBe(before);
    expect(edits.canUndo).toBe(false);
  });
});

describe("Enter", () => {
  it("splits in two, and is one step to undo", () => {
    const edits = make("<h2>One two</h2>");
    edits.split(id(edits, "One"), typed("One "), typed(" two"), false);
    expect(html(edits)).toBe("<h2>One</h2><h2>two</h2>");
    edits.undo();
    expect(html(edits)).toBe("<h2>One two</h2>");
  });
  it("starts ordinary text after a heading, and above when nothing stands before", () => {
    const edits = make("<h2>One</h2>");
    edits.split(id(edits, "One"), typed("One"), typed(""), false);
    expect(html(edits)).toBe("<h2>One</h2><p></p>");
    edits.undo();
    edits.split(id(edits, "One"), typed(""), typed("One"), false);
    expect(html(edits)).toBe("<p></p><h2>One</h2>");
  });
});

it("names pieces in plain words", () => {
  const edits = make(`<p>Text</p><p><img src="data:,"></p><hr>${TABLE}${LIST}`);
  const names = edits.blocks.flatMap((b) => [b, ...b.querySelectorAll<HTMLElement>("*")]).filter((el) => el.dataset.piece).map(nameOf);
  expect([...new Set(names)]).toEqual(["paragraph", "picture", "line", "row", "item"]);
});
