/** Lines that were on the page together. Places are in pixels, counted from the first line of the code block. */
export type Piece = {
  lines: string[];
  /** The place of each line. */
  tops: number[];
  bottom: number;
  /** True when the code starts, or ends, with this piece. */
  first: boolean;
  last: boolean;
};

/** `even` when no line is taller than another, so the height tells how many lines there are. */
export type Measure = { lineHeight: number; height: number; even: boolean };

/** Long code blocks by their place in a message, each filled in as its lines appear. */
export type Codes = Map<string, LongCode>;

export const LINES_MISSING = "[ChatLeaf: some lines were not loaded on the page]";

/**
 * Puts a long code block together from pieces. An editor draws only the lines near the screen, so each look gives another piece.
 *
 * Code repeats itself: blank lines, brackets, whole blocks. So two pieces are joined only where every shared line is equal,
 * and where that also agrees with their place in the block. When in doubt they stay apart, and the gap is reported.
 */
export class LongCode {
  private runs: Piece[] = [];
  private height = 0;
  private uneven = false;

  add(pieces: Piece[], { lineHeight, height, even }: Measure) {
    if (this.complete) {
      // Complete code stays, also when the page draws the block anew and guesses its height again. Only different lines change it.
      const [all] = this.runs as [Piece];
      const known = (p: Piece) => {
        const most = all.lines.length - p.lines.length;
        for (let i = p.last ? Math.max(0, most) : 0; i <= (p.first ? Math.min(0, most) : most); i++) if (same(all, p, i)) return true;
        return false;
      };
      if (pieces.every(known)) return;
      this.runs = [];
      this.uneven = false;
    }
    const moved = height - this.height;
    this.height = height;
    this.uneven ||= !even;
    // The editor guesses the height of lines it has not drawn, and corrects that later. Then only places
    // counted from the start or from the end still hold. Anything between is read again.
    if (Math.abs(moved) > 1) this.runs = this.runs.filter((r) => r.first || r.last).map((r) => (r.first ? r : shift(r, moved)));

    for (const piece of pieces) {
      if (piece.first && piece.last) {
        this.runs = [piece];
        continue;
      }
      // A different beginning means different code, for example after the answer was written again.
      const start = piece.first && this.runs.find((r) => r.first);
      if (start && !same(start, piece, 0)) this.runs = [];
      let whole = piece;
      for (let i = 0; i < this.runs.length; i++) {
        const run = this.runs[i]!;
        const joined = join(run, whole, lineHeight || 20, this.uneven);
        if (!joined) {
          // Different lines in the same place: the older look was measured wrongly. It is read again.
          const clash = !this.uneven && whole.tops[0]! < run.bottom - lineHeight / 2 && run.tops[0]! < whole.bottom - lineHeight / 2;
          if (clash) this.runs.splice(i--, 1);
          continue;
        }
        this.runs.splice(i, 1);
        whole = joined;
        i = -1; // what is now longer may reach another one
      }
      this.runs.push(whole);
      this.runs.sort((a, b) => a.tops[0]! - b.tops[0]!);
    }

    // The last check: as many lines as the height has room for. If not, nothing collected so far can be trusted.
    if (this.complete && !this.uneven && lineHeight && Math.abs(height / lineHeight - this.known) > 0.75) this.runs = pieces.filter((p) => !(p.first && p.last));
  }

  get complete() {
    return this.runs.length === 1 && this.runs[0]!.first && this.runs[0]!.last;
  }

  /** How many lines are known. */
  get known() {
    return this.runs.reduce((n, r) => n + r.lines.length, 0);
  }

  /** Where the first missing lines are, inside the block. */
  get gap(): { top: number; bottom: number } | undefined {
    if (this.complete || !this.runs.length) return undefined;
    const [start, next] = this.runs as [Piece, Piece?];
    if (!start.first) return { top: 0, bottom: start.tops[0]! };
    return { top: start.bottom, bottom: next?.tops[0] ?? this.height };
  }

  get text() {
    if (!this.runs.length) return LINES_MISSING;
    return this.runs.flatMap((run, i) => [
      ...(i || !run.first ? [LINES_MISSING] : []),
      ...run.lines,
      ...(i === this.runs.length - 1 && !run.last ? [LINES_MISSING] : []),
    ]).join("\n");
  }
}

const shift = (p: Piece, by: number): Piece => ({ ...p, tops: p.tops.map((t) => t + by), bottom: p.bottom + by });

/** Whether all lines that both have are equal, when `b` starts `offset` lines after `a`. */
function same(a: Piece, b: Piece, offset: number) {
  for (let i = Math.max(0, offset); i < Math.min(a.lines.length, offset + b.lines.length); i++) {
    if (a.lines[i] !== b.lines[i - offset]) return false;
  }
  return true;
}

const once = (p: Piece, line: string) => p.lines.indexOf(line) === p.lines.lastIndexOf(line);

/** Joins `b`, the newer look, with `a`. */
function join(a: Piece, b: Piece, lineHeight: number, uneven: boolean): Piece | undefined {
  const [m, n] = [a.lines.length, b.lines.length];
  /** How far apart, in pixels, the two saw the first line they share. */
  const apart = (offset: number) => b.tops[Math.max(0, -offset)]! - a.tops[Math.max(0, offset)]!;
  const placed: number[] = [], telling: number[] = [];
  for (let offset = 1 - n; offset < m; offset++) {
    if ((a.first && offset < 0) || (b.first && offset > 0) || (a.last && offset + n > m) || (b.last && offset + n < m)) continue;
    if (!same(a, b, offset)) continue;
    if (Math.abs(apart(offset)) < lineHeight / 2) placed.push(offset);
    if (uneven && a.lines.slice(Math.max(0, offset), offset + n).filter((l) => /\w/.test(l) && once(a, l) && once(b, l)).length >= 3) telling.push(offset);
  }
  // Places can be off when long lines wrap. Then the text decides, but only by lines that occur once, and if it fits in one way.
  const offset = placed[0] ?? (telling.length === 1 ? telling[0] : undefined);
  if (offset === undefined) return undefined;
  const by = apart(offset);
  const old = shift(a, by); // the newer look knows the places best
  const after = offset + n >= m;
  // Lines after the newer look start where it ends, whatever their old place was.
  const late = after ? 0 : b.bottom - old.tops[offset + n]!;
  return {
    lines: [...a.lines.slice(0, Math.max(0, offset)), ...b.lines, ...a.lines.slice(offset + n)],
    tops: [...old.tops.slice(0, Math.max(0, offset)), ...b.tops, ...old.tops.slice(offset + n).map((t) => t + late)],
    bottom: after ? b.bottom : old.bottom + late,
    first: a.first || b.first,
    last: a.last || b.last,
  };
}
