import { describe, expect, it } from "vitest";
import { Order } from "../../src/core/order";
import { Selection, type Look } from "../../src/core/selection";

/** A chat of numbered messages: odd ones are questions, even ones are answers. */
const see = (from: number, to: number, loaded = (_n: number) => true): Look[] => Array.from({ length: to - from + 1 }, (_, i) => {
  const n = from + i;
  const kind = n % 2 ? "prompt" : "answer";
  return { id: `m${n}`, at: n * 100, kind, mark: loaded(n) ? "1" : undefined, read: () => ({ section: { id: `m${n}`, kind, html: `<p>${n}</p>` }, pictures: [] }) };
});
const chosen = (s: Selection) => s.sections().map((x) => Number(x.id.slice(1)));

describe("the order of a chat seen in parts", () => {
  it("puts overlapping parts together, in both directions", () => {
    const order = new Order();
    order.add(see(5, 8));
    order.add(see(7, 10));
    order.add(see(2, 5));
    expect(order.ids).toEqual(["m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9", "m10"]);
    expect(order.between("m10", "m2").whole).toBe(true);
  });

  it("knows when something is missing after a jump, and when it is filled in", () => {
    const order = new Order();
    order.add(see(20, 22));
    order.add(see(1, 3));
    expect(order.ids).toEqual(["m1", "m2", "m3", "m20", "m21", "m22"]);
    expect(order.between("m2", "m21")).toEqual({ ids: ["m2", "m3", "m20", "m21"], whole: false });
    expect(order.before("m20")).toBeUndefined();
    for (let n = 3; n < 20; n++) order.add(see(n, n + 1));
    expect(order.ids).toEqual(Array.from({ length: 22 }, (_, i) => `m${i + 1}`));
    expect(order.between("m1", "m22").whole).toBe(true);
  });

  it("does not join messages across an empty place", () => {
    const order = new Order();
    order.add([...see(1, 2), null, ...see(5, 6)]);
    expect(order.between("m1", "m6").whole).toBe(false);
    order.add(see(2, 5));
    expect(order.between("m1", "m6")).toEqual({ ids: ["m1", "m2", "m3", "m4", "m5", "m6"], whole: true });
  });
});

describe("ticking", () => {
  it("keeps messages that the page has removed, in the order of the chat", () => {
    const s = new Selection();
    s.look(see(41, 44));
    s.tick("m44", true, { withQuestion: true });
    for (let n = 40; n > 0; n--) s.look(see(n, n + 3));
    s.tick("m2", true, { withQuestion: true });
    expect(chosen(s)).toEqual([1, 2, 43, 44]);
    expect(s.waiting).toBe(false);
  });

  it("ticks the question only when asked, and lets you take it away", () => {
    const s = new Selection();
    s.look(see(1, 4));
    s.tick("m4", true, { withQuestion: false });
    expect(chosen(s)).toEqual([4]);
    s.tick("m2", true, { withQuestion: true });
    s.tick("m1", false, { withQuestion: true });
    s.look(see(1, 4));
    expect(chosen(s)).toEqual([2, 4]);
  });

  it("waits for a question that is not loaded", () => {
    const s = new Selection();
    s.look(see(1, 4, (n) => n !== 3));
    s.tick("m4", true, { withQuestion: true });
    expect([chosen(s), s.waiting]).toEqual([[4], true]);
    s.look(see(1, 4));
    expect([chosen(s), s.waiting]).toEqual([[3, 4], false]);
  });

  it("fills a range as its messages load, and leaves out what you untick", () => {
    const s = new Selection();
    s.look(see(1, 3));
    s.tick("m1", true, { withQuestion: true });
    s.look(see(12, 14)); // jumped
    s.tick("m13", true, { from: "m1", withQuestion: true });
    expect([chosen(s), s.waiting]).toEqual([[1, 2, 3, 12, 13], true]);
    s.tick("m2", false, { withQuestion: true });
    for (let n = 11; n > 1; n--) s.look(see(n, n + 2));
    expect([chosen(s), s.waiting]).toEqual([[1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], false]);
    s.tick("m5", true, { withQuestion: true });
    s.tick("m9", false, { from: "m5", withQuestion: true });
    expect(chosen(s)).toEqual([1, 3, 4, 10, 11, 12, 13]);
  });
});
