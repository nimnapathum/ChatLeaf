import type { NewPart } from "./binder";
import type { Asset, ExportDoc } from "./export-doc";

/**
 * How a document gets from the chat tab to the preview tab. The preview asks the chat tab for it,
 * one picture at a time, because one browser message can hold at most 64 MiB. Nothing is stored, except what goes into the binder.
 */
export type PreviewDoc = Omit<ExportDoc, "assets" | "exportedAt"> & { exportedAt: string; pictures: string[] };

export type Request =
  | { type: "status" }
  | { type: "open"; index: number }
  | { type: "choose" }
  /** On any other website: save its main part, or let someone pick one. */
  | { type: "page"; pick: boolean }
  | { type: "preview"; key: string }
  | { type: "document"; key: string }
  | { type: "picture"; key: string; id: string }
  /** Puts something into the binder: its pictures first, then the rest. */
  | { type: "bind-picture"; part: string; id: string; data: string }
  | { type: "bind"; part: NewPart }
  /** Opens the binder. */
  | { type: "binder" };

/** The answer to `bind`: how many parts there are now, or why it did not work. */
export type Bound = { parts: number } | { problem: "private" | "full" | "gone" };

const KEEP = 5;

export class Handover {
  private docs = new Map<string, ExportDoc>();

  add(doc: ExportDoc): string {
    const key = crypto.randomUUID();
    this.docs.set(key, doc);
    // Older previews keep what they have already loaded; only refreshing them stops working.
    if (this.docs.size > KEEP) this.docs.delete(this.docs.keys().next().value!);
    return key;
  }

  document(key: string): PreviewDoc | undefined {
    const doc = this.docs.get(key);
    if (!doc) return undefined;
    const { assets, exportedAt, ...rest } = doc;
    return { ...rest, exportedAt: exportedAt.toISOString(), pictures: assets.map((a) => a.id) };
  }

  /** The picture as a data: address, because browser messages carry only text. */
  async picture(key: string, id: string): Promise<string | undefined> {
    const asset = this.docs.get(key)?.assets.find((a) => a.id === id);
    return asset && dataUrl(asset);
  }
}

export const dataUrl = (asset: Asset) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(new Blob([asset.data as Uint8Array<ArrayBuffer>], { type: asset.type }));
});
