import type { Asset, PictureRef } from "./export-doc";

const EXTENSION: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "image/svg+xml": "svg",
};

export type Collected = { assets: Asset[]; linked: Record<string, string>; failed: PictureRef[] };

/**
 * Copies the pictures. One from another website may refuse to be read;
 * its web address is kept instead. Anything else that fails is reported,
 * also a picture of the chat's own website: its address works only while you are signed in.
 */
export async function collectPictures(refs: PictureRef[]): Promise<Collected> {
  const out: Collected = { assets: [], linked: {}, failed: [] };
  const results = await Promise.all(refs.map((ref) => read(ref).catch(() => undefined)));
  results.forEach((result, i) => {
    const ref = refs[i]!;
    if (result) out.assets.push({ id: ref.id, name: pictureName(out.assets.length + 1, ref.alt, EXTENSION[result.type]!), ...result });
    else if (/^https?:/.test(ref.src) && new URL(ref.src).origin !== location.origin) out.linked[ref.id] = ref.src;
    else out.failed.push(ref);
  });
  return out;
}

async function read(ref: PictureRef): Promise<{ type: string; data: Uint8Array } | undefined> {
  const response = await fetch(ref.src, { credentials: "same-origin", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) return undefined;
  const type = (response.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!EXTENSION[type]) return undefined;
  const data = new Uint8Array(await response.arrayBuffer());
  if (!data.length) return undefined;
  if (type !== "image/svg+xml") return { type, data };
  const svg = cleanSvg(new TextDecoder().decode(data));
  return svg ? { type, data: new TextEncoder().encode(svg) } : undefined;
}

/** An SVG file can carry scripts, so those are removed. Drawings made for dark mode get dark lines. */
export function cleanSvg(source: string): string | undefined {
  const doc = new DOMParser().parseFromString(source, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName !== "svg" || doc.querySelector("parsererror")) return undefined;
  for (const el of [...doc.querySelectorAll("*")]) {
    if (/^(script|foreignObject|iframe|object|embed)$/i.test(el.localName)) {
      el.remove();
      continue;
    }
    for (const attr of [...el.attributes]) {
      const isLink = attr.localName === "href" && !/^(#|data:image\/(png|jpeg|webp|gif))/.test(attr.value.trim());
      if (/^on/i.test(attr.name) || isLink) el.removeAttribute(attr.name);
    }
  }
  const style = root.getAttribute("style");
  if (style) root.setAttribute("style", style.replace(/(^|;)(\s*color\s*:\s*)(#fff(?:fff)?\b|white\b|rgba?\(\s*2[2-5]\d[\s,]+2[2-5]\d[\s,]+2[2-5]\d[^)]*\))/i, "$1$2#1d2225"));
  return new XMLSerializer().serializeToString(root);
}

export function pictureName(number: number, alt: string, extension: string): string {
  const base = fileName(alt.replace(/\.(png|jpe?g|webp|gif|avif|svg)$/i, ""), 40);
  return `${String(number).padStart(2, "0")}-${base || "picture"}.${extension}`;
}

export function fileName(title: string, max = 80): string {
  const name = title.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").slice(0, max).replace(/^-+|-+$/g, "").replace(/[\uD800-\uDBFF]$/, "");
  // Windows keeps these names for devices and refuses files called that.
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? `${name}-chat` : name;
}
