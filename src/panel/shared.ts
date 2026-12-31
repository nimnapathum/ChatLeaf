import type { Box } from "./panel";

export const plural = (n: number, word: string) => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;
export const join = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0] ?? "");

export function boxOf(parts: Element[]): Box {
  const all = parts.map((p) => p.getBoundingClientRect());
  const boxes = all.filter((b) => b.width || b.height);
  const use = boxes.length ? boxes : all;
  return {
    top: Math.min(...use.map((b) => b.top)), left: Math.min(...use.map((b) => b.left)),
    right: Math.max(...use.map((b) => b.right)), bottom: Math.max(...use.map((b) => b.bottom)),
  };
}
