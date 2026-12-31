import { describe, expect, it } from "vitest";
import { LINES_MISSING, LongCode, type Piece } from "../../src/core/long-code";

/** Code that repeats itself as much as real code can: 40 equal functions, and long runs of equal lines. */
const lines = [
  ...Array.from({ length: 40 }, () => ["function step() {", "  if (ready) {", "    go();", "  }", "}", ""]).flat(),
  ...Array.from({ length: 200 }, () => "0, 0, 0, 0,"),
  ...Array.from({ length: 300 }, (_, i) => (i % 3 ? "" : `value_${i} = ${i}`)),
  "end",
];
const H = 19;
const cut = (from: number, to: number, shift = 0, all = lines): Piece => ({
  lines: all.slice(from, to), tops: all.slice(from, to).map((_, i) => (from + i) * H + shift), bottom: to * H + shift, first: from === 0, last: to >= all.length,
});
const size = (all = lines, extra = 0, even = true) => ({ lineHeight: H, height: all.length * H + extra, even });

describe("long code put together from pieces", () => {
  it("joins repeated code in the right place, from either end", () => {
    for (const way of [1, -1]) {
      const code = new LongCode();
      const starts = Array.from({ length: Math.ceil(lines.length / 60) }, (_, i) => i * 60);
      for (const from of way > 0 ? starts : starts.reverse()) code.add([cut(from, Math.min(lines.length, from + 90))], size());
      expect(code.complete).toBe(true);
      expect(code.text.split("\n")).toEqual(lines);
    }
  });

  it("fills in after jumps, and reports what is missing until then", () => {
    const code = new LongCode();
    code.add([cut(0, 10), cut(400, 470)], size()); // an editor can show two pieces at once
    code.add([cut(700, lines.length)], size());
    expect(code.complete).toBe(false);
    expect(code.gap).toEqual({ top: 10 * H, bottom: 400 * H });
    expect(code.text.split("\n").filter((l) => l === LINES_MISSING)).toHaveLength(2);
    while (code.gap) {
      const from = Math.max(0, Math.round(code.gap.top / H) - 20);
      code.add([cut(from, Math.min(lines.length, from + 100))], size());
    }
    expect(code.text.split("\n")).toEqual(lines);
  });

  it("does not guess when places are uncertain and the lines say little", () => {
    const code = new LongCode();
    code.add([cut(0, 260)], size());
    code.add([cut(255, 300, 7 * H)], size()); // seven lines off, and only equal zeros in common
    expect(code.complete).toBe(false);
    expect(code.known).toBe(305);
  });

  it("copes with wrong places when the shared lines are telling", () => {
    const unique = Array.from({ length: 300 }, (_, i) => `row ${i}`);
    const code = new LongCode();
    code.add([cut(0, 120, 0, unique)], size(unique, 0, false));
    code.add([cut(100, 220, 9 * H, unique)], size(unique, 0, false));
    code.add([cut(200, 300, -4 * H, unique)], size(unique, 0, false));
    expect(code.text.split("\n")).toEqual(unique);
  });

  it("starts again when the code is different", () => {
    const code = new LongCode();
    code.add([cut(0, 100)], size());
    code.add([{ lines: ["new", "code"], tops: [0, 19], bottom: 38, first: true, last: false }], size());
    expect(code.known).toBe(2);
  });

  it("keeps apart what fits in two ways when places are off", () => {
    const twice = Array.from({ length: 200 }, (_, i) => `row ${i % 20}`);
    const code = new LongCode();
    code.add([cut(0, 60, 0, twice)], size(twice, 0, false));
    code.add([cut(50, 120, 13 * H, twice)], size(twice, 0, false));
    expect(code.complete).toBe(false);
    expect(code.known).toBe(130);
  });

  it("forgets places that a corrected height made wrong", () => {
    const code = new LongCode();
    code.add([cut(0, 40), cut(300, 380, -100 * H)], size(lines, -100 * H)); // the editor guessed too little
    code.add([cut(30, 90)], size());
    expect(code.known).toBe(90);
    code.add([cut(200, 280)], size()); // sits where the forgotten piece seemed to be
    expect(code.gap).toEqual({ top: 90 * H, bottom: 200 * H });
  });

  it("recovers from a piece that was measured in the wrong place", () => {
    const code = new LongCode();
    code.add([cut(0, 60)], size());
    code.add([cut(84, 140, -30 * H)], size()); // six lines per function, so it seems to fit at line 54
    expect(code.known).toBe(110);
    code.add([cut(200, 260)], size());
    for (let i = 0; code.gap && i < 40; i++) {
      const from = Math.max(0, Math.round(code.gap.top / H) - 5);
      code.add([cut(from, Math.min(lines.length, from + 60))], size());
    }
    expect(code.text.split("\n")).toEqual(lines);
  });

  it("keeps complete code when the page draws it anew, and replaces it when the lines differ", () => {
    const code = new LongCode();
    code.add([cut(0, 400), cut(400, lines.length)], size());
    code.add([cut(390, 410)], size());
    expect(code.complete).toBe(true);
    code.add([cut(0, 30)], size(lines, -200 * H));
    code.add([cut(700, lines.length, -200 * H)], size(lines, -200 * H));
    expect(code.text.split("\n")).toEqual(lines);
    code.add([{ lines: ["other"], tops: [0], bottom: H, first: true, last: true }], size(["other"]));
    expect(code.text).toBe("other");
  });

  it("does not call code complete when the height says that lines are missing", () => {
    const code = new LongCode();
    const zeros = Array.from({ length: 100 }, () => "0,");
    code.add([cut(0, 60, 0, zeros)], size(zeros, 30 * H));
    code.add([cut(50, 100, 0, zeros)], size(zeros, 30 * H));
    expect(code.complete).toBe(false);
  });
});
