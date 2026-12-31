/** The clean format in the middle. Adapters fill it; writers read it. */
export type Section = {
  id: string;
  kind: "prompt" | "answer" | "content";
  /** "You" or the name of the assistant for a chat; empty for an article. */
  label?: string;
  /** Clean HTML. Equations are <span data-tex data-display>, pictures are <img data-asset>. */
  html: string;
};

/** A picture that is still on the page and has not been copied yet. */
export type PictureRef = { id: string; src: string; alt: string };

export type Asset = { id: string; name: string; type: string; data: Uint8Array };

export type ExportDoc = {
  title: string;
  sourceUrl: string;
  sourceName: string;
  exportedAt: Date;
  sections: Section[];
  assets: Asset[];
  /** Pictures that stay on the web, by id. */
  linked: Record<string, string>;
};
