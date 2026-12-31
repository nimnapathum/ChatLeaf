import { bookmark, pause, ruler, shown } from "./scrolling";

/** One message on the page: where it is on the screen, and whether everything in it has arrived. */
export type Spot = { id: string; top: number; bottom: number; ready: boolean };

export type Page = {
  scroller: Element;
  /** The part of the window where the chat shows. */
  view(): { top: number; bottom: number };
  /** Copies what is on the page now and says where it is. Empty places have no id. */
  look(): Spot[];
  /** Waits until the copies of these messages are safe, because their pictures can disappear. */
  keep(ids: string[]): Promise<void>;
  /** How long to wait at the top for older messages, when that differs from the usual. */
  olderWait?: number;
  progress(part: number): void;
  signal: AbortSignal;
};

type Direction = 1 | -1;
const UP = -1, DOWN = 1;

/** How long to wait for a message to load, and for older messages to appear at the top. */
const LOAD = 4000, OLDER = 2000, NEWER = 500;

/**
 * Scrolls a chat from end to end so that every message loads once, then goes back to where it started.
 * Returns false when the page did not let it reach both ends.
 *
 * Such a page changes while we scroll: messages get their real height, older ones are added, and it can
 * jump back to the end by itself. So a scroll position means little. Instead, every step holds on to one
 * message and checks how far that message moved. A step counts only when it moved as far as intended,
 * which also means that no message can be passed unseen.
 */
export async function scrollThrough(page: Page, missing: () => "nothing" | "content" | "stretch"): Promise<boolean> {
  const { scroller, signal } = page;
  const { range, top, scrollTo } = ruler(scroller);
  const atEnd = (way: Direction) => (way === UP ? top() <= 2 : top() >= range() - 2);
  const height = () => Math.max(120, page.view().bottom - page.view().top);
  const inView = (s: Spot) => s.bottom > page.view().top && s.top < page.view().bottom;

  /** Places that never loaded. Waiting for them once is enough. */
  const givenUp = new Set<string>();
  let blanksGivenUp = 0;
  let from = top(), to = top();

  const report = () => {
    from = Math.min(from, top());
    to = Math.max(to, top());
    page.progress(range() ? Math.min(1, (to - from) / range()) : 1);
  };

  /** Waits until what is on the screen has loaded and stopped moving. */
  async function settle(way: Direction): Promise<Spot[]> {
    let before = "";
    for (const start = Date.now(); ;) {
      await pause(50, signal);
      await shown(signal);
      const spots = page.look();
      const seen = spots.filter(inView);
      const edge = way === UP ? spots[0] : spots.at(-1);
      const gap = !edge ? Infinity : way === UP ? edge.top - page.view().top : page.view().bottom - edge.bottom;
      const missing = seen.filter((s) => !s.ready && !givenUp.has(s.id));
      const blanks = missing.filter((s) => !s.id).length;
      const now = spots.map((s) => `${s.id}@${Math.round(s.top)}`).join();
      const still = now === before;
      before = now;
      const arrived = missing.length - blanks === 0 && blanks <= blanksGivenUp && (gap < 200 || atEnd(way));
      const late = Date.now() - start > LOAD;
      if (!(still && arrived) && !late) continue;
      if (late) {
        missing.forEach((s) => s.id && givenUp.add(s.id));
        blanksGivenUp = Math.max(blanksGivenUp, blanks);
      } else if (!blanks) blanksGivenUp = 0;
      await page.keep(seen.map((s) => s.id).filter(Boolean));
      signal.throwIfAborted();
      report();
      return page.look(); // time has passed, so measure again
    }
  }

  /** Moves by `size` and makes sure of it. Returns false when the page will not let us. */
  async function step(way: Direction, size: number, spots: Spot[]): Promise<Spot[] | undefined> {
    const named = spots.filter((s) => s.id);
    const near = named.filter((s) => inView(s) && s.ready);
    const list = near.length ? near : named.filter(inView).length ? named.filter(inView) : named;
    const held = way === UP ? list[0] : list.at(-1);
    if (!held) return undefined;
    const goal = held.top - way * size;
    // Measured from the side we come from, because the other side is what changes.
    const behind = way === UP ? range() - top() : top();
    const again = () => scrollTo((way === UP ? range() - behind : behind) + way * size);
    again();
    for (let i = 0; i < 8; i++) {
      const now = await settle(way);
      const there = now.find((s) => s.id === held.id);
      if (!there) {
        again();
        continue;
      }
      const off = there.top - goal;
      if (Math.abs(off) <= height() * 0.15 || (off > 0 ? atEnd(DOWN) : atEnd(UP))) return now;
      scrollTo(top() + off);
    }
    return undefined;
  }

  /** A long message that is copied already fills the screen: go to its other end at once. */
  function stride(way: Direction, spots: Spot[], size: number): number {
    const { top: start, bottom: end } = page.view();
    const long = spots.find((s) => s.id && s.ready && s.top <= start && s.bottom >= end);
    if (!long) return size;
    return Math.max(size, (way === UP ? start - long.top : long.bottom - end) + size / 2);
  }

  /** Goes on until the end, and waits there in case more messages arrive. */
  async function sweep(way: Direction, part: number): Promise<boolean> {
    let spots: Spot[] | undefined = await settle(way);
    while (spots) {
      if (atEnd(way)) {
        const edge = () => (way === UP ? spots![0] : spots!.at(-1))?.id;
        const last = edge();
        const start = Date.now();
        const held = spots;
        while (Date.now() - start < (way === UP ? page.olderWait ?? OLDER : NEWER) && atEnd(way) && edge() === last) {
          await pause(100, signal);
          spots = page.look();
        }
        if (atEnd(way) && edge() === last) return true;
        spots = await step(way, 0, held); // more arrived, or the page jumped: find the same place again
        if (!spots) return false;
      }
      spots = await step(way, stride(way, spots, height() * part), spots);
    }
    return false;
  }

  const spots = page.look();
  const home = spots.find((s) => s.id && inView(s)) ?? spots.find((s) => s.id);
  const goBack = bookmark(scroller, () => (home ? page.look().find((s) => s.id === home.id)?.top : undefined));
  const start = top();
  try {
    const newest = await sweep(DOWN, 0.8) || await sweep(DOWN, 0.4);
    scrollTo(start);
    const oldest = await sweep(UP, 0.8) || await sweep(UP, 0.4);
    givenUp.clear();
    // A whole stretch was passed over: go through once more, with smaller steps.
    if (missing() === "stretch") await sweep(DOWN, 0.5);
    // Single messages did not load: give those a second chance.
    else if (missing() === "content") {
      for (const { id } of page.look().filter((s) => s.id && !s.ready).slice(0, 10)) {
        const there = page.look().find((s) => s.id === id);
        if (!there) continue;
        scrollTo(top() + there.top - page.view().top - 40);
        await settle(DOWN);
      }
    }
    return newest && oldest;
  } finally {
    // Also after Stop.
    await goBack();
  }
}
