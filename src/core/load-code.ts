import { pause, ruler, shown } from "./scrolling";

/** Lines of code that the page has not shown yet, and where they are on the screen. */
export type CodeGap = { block: Element; top: number; bottom: number; known: number };

type Page = {
  scroller: Element;
  view(): { top: number; bottom: number };
  /** Reads the code again. "gone" when the message is no longer on the page. */
  look(): CodeGap | "gone" | undefined;
  /** Goes to where the message was at the start. */
  back(): Promise<void>;
  signal: AbortSignal;
};

/** How long an editor may take to draw lines after a scroll. */
const DRAW = 1200;

/** Scrolls through long code until every line has been on the page once. Returns false when some never appear. */
export async function loadCode({ scroller, view, look, back, signal }: Page): Promise<boolean> {
  let stuck = 0, lost = 0, most = 0, idle = 0;
  for (let gap: ReturnType<Page["look"]> = look(); gap; ) {
    if (gap === "gone") {
      // When the editor corrects its height, the page can slide to another message and remove this one. The lines so far are kept.
      if (++lost > 3) return false;
      await back();
      signal.throwIfAborted();
      gap = look();
      continue;
    }
    // The gap starts just below the top, so the lines before it are drawn too and the pieces overlap.
    bring(gap, scroller, view(), [0.12, 0.5, 0.8][stuck]!);
    const { known } = gap;
    // Lines can be read again after the editor corrects its height, but not forever.
    idle = known > most ? 0 : idle + 1;
    most = Math.max(most, known);
    if (idle > 60) return false;
    let now: ReturnType<Page["look"]> = gap;
    for (const start = Date.now(); Date.now() - start < DRAW; ) {
      await pause(40, signal);
      await shown(signal);
      now = look();
      if (!now || now === "gone" || now.known !== known) break;
    }
    stuck = now && now !== "gone" && now.known === known ? stuck + 1 : 0;
    if (!stuck && now !== "gone") lost = 0;
    if (stuck === 3) return false;
    gap = now;
  }
  return true;
}

function bring(gap: CodeGap, scroller: Element, view: { top: number; bottom: number }, part: number) {
  // Some code blocks scroll by themselves inside the message.
  let inner: Element | null = gap.block;
  while (inner && inner !== scroller && !(inner.scrollHeight > inner.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(inner).overflowY))) inner = inner.parentElement;
  let { top } = gap;
  if (inner && inner !== scroller && !inner.contains(scroller)) {
    const before = inner.scrollTop;
    inner.scrollTo({ top: before + top - inner.getBoundingClientRect().top - inner.clientHeight * part, behavior: "instant" });
    top -= inner.scrollTop - before;
  }
  const { top: now, scrollTo } = ruler(scroller);
  scrollTo(now() + top - view.top - (view.bottom - view.top) * part);
}
