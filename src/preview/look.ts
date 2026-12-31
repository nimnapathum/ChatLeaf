/** The person's own look for the pages. Every part is optional: without it, the style's own look counts. */
export type Look = { font: string; text: number; margins: "" | "narrow" | "wide"; colour: string; name: string; logo: string };
export const USUAL: Look = { font: "", text: 1, margins: "", colour: "", name: "", logo: "" };

/** Fonts that computers already have, with the closest one for each system. Nothing is downloaded. */
export const FONTS: Record<string, string> = {
  plain: 'Helvetica, Arial, "Liberation Sans", sans-serif',
  book: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif',
  classic: '"Times New Roman", Times, "Liberation Serif", serif',
  typewriter: '"Courier New", Courier, "Liberation Mono", monospace',
};

/** What was stored may be old or damaged, so each part is checked. */
export function readLook(stored: string | null): Look {
  let last: Partial<Look> = {};
  try {
    last = JSON.parse(stored ?? "{}") ?? {};
  } catch { /* Start with the usual look. */ }
  return {
    font: last.font && last.font in FONTS ? last.font : "",
    text: [0.9, 1, 1.15].includes(last.text!) ? last.text! : 1,
    margins: last.margins === "narrow" || last.margins === "wide" ? last.margins : "",
    colour: /^#[0-9a-f]{6}$/i.test(last.colour ?? "") ? last.colour! : "",
    name: typeof last.name === "string" ? last.name.slice(0, 80) : "",
    logo: typeof last.logo === "string" && last.logo.startsWith("data:image/png;base64,") ? last.logo : "",
  };
}

export function applyLook(sheet: HTMLElement, look: Look) {
  const { style } = sheet;
  if (look.font) style.setProperty("--font", FONTS[look.font]!);
  if (look.text !== 1) style.setProperty("--text", String(look.text));
  if (look.margins) sheet.dataset.margins = look.margins;
  if (look.colour) {
    const colour = readable(look.colour);
    style.setProperty("--accent", colour);
    style.setProperty("--tint", `color-mix(in srgb, ${colour} 9%, white)`);
  }
}

/** The name and the logo, above the title on the first page. */
export function letterhead(look: Look): HTMLElement | undefined {
  const name = look.name.trim();
  if (!name && !look.logo) return undefined;
  const head = document.createElement("div");
  head.className = "letterhead";
  if (look.logo) {
    const img = document.createElement("img");
    img.src = look.logo;
    img.alt = name ? "" : "Logo";
    head.append(img);
  }
  if (name) head.append(Object.assign(document.createElement("span"), { textContent: name }));
  return head;
}

/** Makes a colour darker until words in it are easy to read on white: a contrast of 4.5 to 1. */
export function readable(colour: string): string {
  let parts = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  const light = () => {
    const [r, g, b] = parts.map((p) => (p / 255 <= 0.04045 ? p / 255 / 12.92 : ((p / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  while (1.05 / (light() + 0.05) < 4.5) parts = parts.map((p) => Math.floor(p * 0.96));
  return `#${parts.map((p) => p.toString(16).padStart(2, "0")).join("")}`;
}

/** Makes the logo small enough to remember, and turns it into plain PNG, so that nothing in the file can run. */
export async function smallLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const [w, h] = [img.naturalWidth || 300, img.naturalHeight || 150];
    const scale = Math.min(1, 720 / w, 240 / h) || 1;
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) });
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}
