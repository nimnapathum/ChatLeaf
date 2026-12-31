import type { PictureRef, Section } from "../core/export-doc";
import type { CodeGap } from "../core/load-code";
import type { Codes } from "../core/long-code";

export type SectionRef = {
  /** Stays the same while the chat is open. Empty for a placeholder whose content is not known yet. */
  id: string;
  kind: Section["kind"];
  element: Element;
  /** The parts of the page that hold the content, in reading order. */
  parts: Element[];
  /** What to draw the crop marks around, when that is more than the parts. */
  outline?: Element[];
  /** False when the page has only an empty placeholder here. */
  loaded: boolean;
  /** True while the answer is still being written. */
  writing: boolean;
};

export interface SiteAdapter {
  name: string;
  matches(url: URL): boolean;
  /** True when this address should show content, so finding none means the page has changed. */
  expectsSections(url: URL): boolean;
  title(): string;
  /** The part of the window where the chat shows, without the page's own bars. */
  view(): { top: number; left: number; right: number; bottom: number };
  /** How long older messages can take to appear at the top, in milliseconds. */
  olderWait?: number;
  /** The element that scrolls the chat. */
  scroller(): Element;
  listSections(): SectionRef[];
  /** `codes` collects long code over several reads. Without it, only what is on the page now counts. */
  readSection(ref: SectionRef, codes?: Codes): { section: Section; pictures: PictureRef[] };
  /** The first lines of long code that no read has seen yet. */
  codeGap(ref: SectionRef, codes: Codes): CodeGap | undefined;
}
