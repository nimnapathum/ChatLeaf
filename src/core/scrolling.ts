export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

/** A hidden tab does not draw, so nothing would load. Wait until it is visible again. */
export async function shown(signal: AbortSignal) {
  while (document.hidden) await pause(250, signal);
}

/** Scroll positions counted from the top, also for a chat that the browser counts from the bottom. */
export function ruler(scroller: Element) {
  const reversed = getComputedStyle(scroller).flexDirection === "column-reverse";
  const range = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  return {
    range,
    top: () => scroller.scrollTop + (reversed ? range() : 0),
    scrollTo: (y: number) => scroller.scrollTo({ top: Math.max(0, Math.min(range(), y)) - (reversed ? range() : 0), behavior: "instant" }),
  };
}

/** Remembers the place of one message on the screen. Call the result to go back there. */
export function bookmark(scroller: Element, place: () => number | undefined): () => Promise<void> {
  const { range, top, scrollTo } = ruler(scroller);
  const home = place();
  const above = range() - top(); // counted from the end, because older messages may be added at the start
  return async () => {
    scrollTo(range() - above);
    const calm = new AbortController().signal;
    for (let i = 0; home !== undefined && !document.hidden && i < 6; i++) {
      await pause(60, calm);
      const now = place();
      if (now === undefined) scrollTo(range() - above);
      else if (Math.abs(now - home) > 1) scrollTo(top() + now - home);
      else if (i > 1) break;
    }
  };
}
