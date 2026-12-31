import { strToU8, zipSync } from "fflate";
import type { ExportDoc } from "./export-doc";
import { toMarkdown } from "./markdown";
import { fileName } from "./pictures";

/** One .md file, or a .zip with an images folder when there are pictures to save. */
export function markdownFile(doc: ExportDoc): { name: string; blob: Blob } {
  const base = fileName(doc.title) || "chat";
  const paths = new Map(doc.assets.map((a) => [a.id, `images/${encodeURIComponent(a.name)}`]));
  const text = toMarkdown(doc, (id) => paths.get(id) ?? doc.linked[id]);
  if (!doc.assets.length) return { name: `${base}.md`, blob: new Blob([text], { type: "text/markdown;charset=utf-8" }) };
  const files: Record<string, Uint8Array> = { [`${base}.md`]: strToU8(text) };
  for (const asset of doc.assets) files[`images/${asset.name}`] = asset.data;
  return { name: `${base}.zip`, blob: new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: "application/zip" }) };
}

export function download({ name, blob }: { name: string; blob: Blob }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
