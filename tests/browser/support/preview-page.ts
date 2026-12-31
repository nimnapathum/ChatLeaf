import type { Page } from "@playwright/test";
import { expect, saveButton, signedInChat } from "./chrome";

export const CHAT = "/c/00000000-0000-0000-0000-000000000000";
export const words = (n: number, seed: number) => Array.from({ length: n }, (_, i) => ["water", "soil", "root", "stone", "rain", "slope", "bed", "mulch", "sedge", "drain", "path", "clay"][(i * 7 + seed * 5 + ((i * i) % 11)) % 12]).join(" ");
const tex = (code: string, display = false) => `<span><math${display ? ' display="block"' : ""}><semantics><mi>x</mi><annotation encoding="application/x-tex">${code}</annotation></semantics></math></span>`;

/** Invented, and difficult on purpose. Every piece of text carries a number, so that a lost one is noticed. */
export const LONG = [
  "<h2>Long paragraphs</h2>",
  ...Array.from({ length: 9 }, (_, i) => `<p>[p${i}] ${words(150, i)} <strong>[p${i}_bold]</strong> ${words(20, i)} <a href="https://example.org/${i}">[p${i}_link]</a>.</p>`),
  "<h2>Long code</h2><p>Here is the program:</p>",
  `<div data-markdown-copy="code-block"><div data-markdown-copy="exclude"><span>Python</span></div><div role="textbox" data-language="python">${Array.from({ length: 130 }, (_, i) => `<div>${" ".repeat((i % 4) * 4)}value_${i} = "line ${i}"  # note ${i}</div>`).join("")}</div></div>`,
  `<pre><code>${"unbroken".repeat(60)}</code></pre>`,
  "<h2>Wide table</h2>",
  `<table><thead><tr>${Array.from({ length: 11 }, (_, i) => `<th>Measurement${i}</th>`).join("")}</tr></thead><tbody>${Array.from({ length: 4 }, (_, r) => `<tr>${Array.from({ length: 11 }, (_, c) => `<td>${r * 100 + c}.5</td>`).join("")}</tr>`).join("")}</tbody></table>`,
  "<h2>Long table</h2>",
  `<table><thead><tr><th>Plant</th><th>Litres</th><th>Notes</th></tr></thead><tbody>${Array.from({ length: 60 }, (_, i) => `<tr><td>[row${i}]</td><td>${i * 3}</td><td>${words(4 + (i % 9), i)}</td></tr>`).join("")}</tbody></table>`,
  "<h2>One tall row</h2>",
  `<table><tbody><tr><th>Part</th><th>Text</th></tr><tr><td>[tall]</td><td>${Array.from({ length: 12 }, (_, i) => `[t${i}] ${words(60, i)}`).join("<br>")}</td></tr></tbody></table>`,
  "<h2>Lists</h2>",
  `<ol start="4">${Array.from({ length: 30 }, (_, i) => `<li><p>[item${i}] ${words(12, i)}</p>${i % 3 ? "" : `<ul><li>[sub${i}] ${words(9, i)}</li></ul>`}</li>`).join("")}</ol>`,
  "<h2>Equations</h2>",
  `<p>A short one, ${tex("e^{i\\pi}+1=0")}, sits in the line.</p>`,
  tex("\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}\\begin{pmatrix}x\\\\y\\end{pmatrix}=\\begin{pmatrix}ax+by\\\\cx+dy\\end{pmatrix}", true),
  tex(`S=${Array.from({ length: 26 }, (_, i) => `x_{${i}}^{2}`).join("+")}`, true),
  tex("\\notacommand{x}", true),
  "<h2>Pictures</h2>",
  '<p>A tall picture:</p><p><img alt="tall" data-tall></p><p><img alt="wide" data-wide></p>',
  `<blockquote>${Array.from({ length: 5 }, (_, i) => `<p>[quote${i}] ${words(70, i)}</p>`).join("")}</blockquote>`,
  "<p>[end]</p>",
].join("");

export const longChat = signedInChat
  .replaceAll(/<p>Call <span data-markdown-copy="inline-code">[\s\S]*?A d<\/span><\/span><\/span>\.<\/p>/g, () => LONG)
  .replaceAll("Work out the water it holds", () => `[question] ${words(30, 3)}`)
  .replace("</body>", `<script>for (const [s, w, h] of [["tall", 500, 2400], ["wide", 2400, 500]]) document.querySelectorAll("[data-" + s + "]").forEach((img) => {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d");
    x.fillStyle = "#bcd9e4"; x.fillRect(0, 0, w, h); x.fillStyle = "#37604a"; x.fillRect(20, 20, w - 40, h - 40); c.toBlob((b) => { img.src = URL.createObjectURL(b); });
  });</script></body>`);

export async function preview(page: Page, turn: string) {
  const answer = page.locator(`[data-turn-key="${turn}"] [data-markdown-text-style]`).last();
  await answer.scrollIntoViewIfNeeded();
  await answer.hover({ position: { x: 20, y: 10 } });
  await saveButton(page).click();
  const [tab] = await Promise.all([page.context().waitForEvent("page", { timeout: 10_000 }), page.getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  return tab;
}

/** Everything that goes past the edge of a page. */
export const cutOff = (tab: Page) => tab.evaluate(() => {
  document.querySelector<HTMLElement>("#sheets")!.style.zoom = "1";
  return [...document.querySelectorAll(".flow")].flatMap((flow, i) => {
    const page = flow.getBoundingClientRect();
    return [...flow.querySelectorAll("*")].filter((el) => {
      if (el.closest(".katex") && !el.matches(".base")) return false;
      const box = el.getBoundingClientRect();
      return box.width && box.height && (box.right > page.right + 1.5 || box.left < page.left - 1.5 || box.bottom > page.bottom + 1.5);
    }).map((el) => `page ${i + 1}: ${el.tagName}.${el.className} ${el.textContent?.slice(0, 40)}`);
  });
});
