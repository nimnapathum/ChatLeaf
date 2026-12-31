export type Seen = { id: string; at: number };
type Entry = Seen & {
  /** True when nothing can be between this one and the one before: they were next to each other on the page. */
  joined: boolean;
};

/**
 * Remembers the order of messages in a chat that shows only a few of them at a time.
 * Each look at the page adds a stretch; overlapping stretches are put together.
 */
export class Order {
  private entries: Entry[] = [];

  get ids(): string[] {
    return this.entries.map((e) => e.id);
  }

  private index(id: string) {
    return this.entries.findIndex((e) => e.id === id);
  }

  /** `null` stands for something on the page that has no content yet. */
  add(page: (Seen | null)[]) {
    let run: Seen[] = [];
    for (const item of [...page, null]) {
      if (item) run.push(item);
      else {
        if (run.length) this.addRun(run);
        run = [];
      }
    }
  }

  private addRun(run: Seen[]) {
    const known = run.findIndex((s) => this.index(s.id) >= 0);
    let place: number;
    if (known >= 0) place = this.index(run[known]!.id);
    else {
      // Nothing in common with earlier looks: go by the position on the page.
      const after = this.entries.findIndex((e) => e.at > run[0]!.at);
      place = after < 0 ? this.entries.length : after;
    }
    run.forEach((seen, i) => {
      let now = this.index(seen.id);
      if (now >= 0 && now < place) {
        // The page disagrees with an earlier guess. The page is right.
        this.entries.splice(now, 1);
        place--;
        now = -1;
      }
      if (now < 0) {
        this.entries.splice(place, 0, { ...seen, joined: false });
        const next = this.entries[place + 1];
        if (next) next.joined = false;
        now = place;
      }
      const entry = this.entries[now]!;
      entry.at = seen.at;
      if (i > 0 && this.entries[now - 1]?.id === run[i - 1]!.id) entry.joined = true;
      place = now + 1;
    });
  }

  /** The message just before, when it is certain that none is missing in between. */
  before(id: string): string | undefined {
    const i = this.index(id);
    return this.entries[i]?.joined ? this.entries[i - 1]?.id : undefined;
  }

  /** Everything from one message to another, and whether some in between were never seen. */
  between(a: string, b: string): { ids: string[]; whole: boolean } {
    const [from, to] = [this.index(a), this.index(b)].sort((x, y) => x - y) as [number, number];
    if (from < 0) return { ids: [], whole: false };
    const part = this.entries.slice(from, to + 1);
    return { ids: part.map((e) => e.id), whole: part.slice(1).every((e) => e.joined) };
  }
}
