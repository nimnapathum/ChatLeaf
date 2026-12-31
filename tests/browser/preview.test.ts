import { writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, saveButton, signedInChat, test } from "./support/chrome";
import { bar, start } from "./support/long-chat";

const CHAT = "/c/00000000-0000-0000-0000-000000000000";
const words = (n: number, seed: number) => Array.from({ length: n }, (_, i) => ["water", "soil", "root", "stone", "rain", "slope", "bed", "mulch", "sedge", "drain", "path", "clay"][(i * 7 + seed * 5 + ((i * i) % 11)) % 12]).join(" ");
const tex = (code: string, display = false) => `<span><math${display ? ' display="block"' : ""}><semantics><mi>x</mi><annotation encoding="application/x-tex">${code}</annotation></semantics></math></span>`;

/** Invented, and difficult on purpose. Every piece of text carries a number, so that a lost one is noticed. */
const LONG = [
  "<h2>Long paragraphs</h2>",
  ...Array.from({ length: 9 }, (_, i) => `<p>[p${i}] ${words(150, i)} <strong>[p${i} bold]</strong> ${words(20, i)} <a href="https://example.org/${i}">[p${i} link]</a>.</p>`),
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

const longChat = signedInChat
  .replaceAll(/<p>Call <span data-markdown-copy="inline-code">[\s\S]*?A d<\/span><\/span><\/span>\.<\/p>/g, () => LONG)
  .replaceAll("Work out the water it holds", () => `[question] ${words(30, 3)}`)
  .replace("</body>", `<script>for (const [s, w, h] of [["tall", 500, 2400], ["wide", 2400, 500]]) document.querySelectorAll("[data-" + s + "]").forEach((img) => {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), x = c.getContext("2d");
    x.fillStyle = "#bcd9e4"; x.fillRect(0, 0, w, h); x.fillStyle = "#37604a"; x.fillRect(20, 20, w - 40, h - 40); c.toBlob((b) => { img.src = URL.createObjectURL(b); });
  });</script></body>`);

async function preview(page: Page, turn: string) {
  const answer = page.locator(`[data-turn-key="${turn}"] [data-markdown-text-style]`).last();
  await answer.scrollIntoViewIfNeeded();
  await answer.hover({ position: { x: 20, y: 10 } });
  await saveButton(page).click();
  const [tab] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  return tab;
}

/** Everything that goes past the edge of a page. */
const cutOff = (tab: Page) => tab.evaluate(() => {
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

test("shows an answer as it will print", async ({ open }) => {
  const tab = await preview(await open(signedInChat, CHAT), "t1");
  await expect(tab).toHaveTitle("Rain garden plan");
  await expect(tab.getByRole("status")).toHaveText(/^\d pages?$/);
  await expect(tab.getByRole("img")).toHaveCount(2);
  await expect(tab.locator(".question")).toContainText("Keep it *cheap*.");
  await expect(tab.locator(".flow strong").first()).toHaveText("Size:");
  expect(await cutOff(tab)).toEqual([]);
  if (process.env.SHOTS) await tab.screenshot({ path: `${process.env.SHOTS}/preview.png` });

  await tab.getByLabel("Title").fill("My garden");
  await expect(tab.locator(".doc-head h1")).toHaveText("My garden");
  await expect(tab).toHaveTitle("My garden");
  await tab.getByText("Letter").click();
  await tab.getByLabel("Date saved").uncheck();
  await expect(tab.locator(".sheet").first()).toHaveAttribute("data-size", "Letter");
  await expect(tab.locator(".doc-head")).not.toContainText("Saved on");

  await tab.reload(); // works while the chat is open, and remembers the choices
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled();
  await expect(tab.getByLabel("Letter")).toBeChecked();
  await expect(tab.getByLabel("Date saved")).not.toBeChecked();
});

for (const style of ["Chat", "Report"]) test(`splits a long answer without losing or cutting anything: ${style}`, async ({ open }) => {
  const tab = await preview(await open(longChat, CHAT), "t2");
  await tab.getByRole("radio", { name: style }).check({ force: true });
  await expect(tab.locator("#sheets")).toHaveClass(`as-${style.toLowerCase()}`);
  const errors: string[] = [];
  tab.on("pageerror", (e) => errors.push(String(e)));
  for (const size of ["A4", "Letter"] as const) {
    await tab.getByText(size, { exact: true }).click();
    await expect(tab.locator(".sheet").first()).toHaveAttribute("data-size", size);
    expect(await cutOff(tab), size).toEqual([]);

    const found = await tab.evaluate(() => {
      const text = [...document.querySelectorAll(".flow")].map((f) => f.textContent).join("\n");
      const flows = [...document.querySelectorAll(".flow")];
      return {
        text,
        code: [...document.querySelectorAll(".flow pre")].map((p) => p.textContent).join(""),
        numbers: [...document.querySelectorAll<HTMLOListElement>(".flow > ol")].map((o) => [o.start, o.querySelector(":scope > li:not(.continued) p")?.textContent?.match(/\d+/)?.[0]]),
        lastOnPage: flows.slice(0, -1).map((f) => f.lastElementChild!.tagName),
        space: flows.slice(0, -1).map((f) => Math.round(100 * (f.getBoundingClientRect().bottom - f.lastElementChild!.getBoundingClientRect().bottom) / f.clientHeight)),
        headers: [...document.querySelectorAll(".flow table")].filter((t) => /\[row/.test(t.textContent!)).map((t) => t.querySelector("tr")!.textContent),
        columns: [...document.querySelectorAll<HTMLTableElement>(".flow table")].filter((t) => /\[row/.test(t.textContent!)).map((t) => Math.round(t.rows[0]!.cells[1]!.getBoundingClientRect().left)),
      };
    });
    const marks = [...LONG.matchAll(/\[[a-z]+\d*( bold| link)?\]/g)].map((m) => m[0]);
    expect([...found.text.matchAll(/\[[a-z]+\d*( bold| link)?\]/g)].map((m) => m[0]), size).toEqual(["[question]", ...marks]);
    for (let i = 0; i < 9; i++) expect(found.text.replace(/\s+/g, " ")).toContain(words(150, i).split(" ").slice(-6).join(" "));
    expect(found.code).toBe(Array.from({ length: 130 }, (_, i) => `${" ".repeat((i % 4) * 4)}value_${i} = "line ${i}"  # note ${i}`).join("\n") + "unbroken".repeat(60));
    for (const [start, item] of found.numbers) if (item) expect(Number(item) + 4 - Number(start)).toBeLessThanOrEqual(1);
    expect(found.lastOnPage.filter((t) => /^H\d$/.test(t))).toEqual([]);
    expect(new Set(found.headers)).toEqual(new Set(["PlantLitresNotes"]));
    expect(Math.max(...found.columns) - Math.min(...found.columns)).toBeLessThanOrEqual(2);
    if (process.env.SHOTS) console.log(style, size, "space left at the end of each page, %:", found.space.join(" "));

    const smallest = await tab.locator(".equation .katex").evaluateAll((all) => Math.min(...all.map((el) => parseFloat(getComputedStyle(el).fontSize))));
    expect(smallest, "equations stay readable").toBeGreaterThan(13);
    const overlaps = await tab.locator(".equation.wrapped").evaluateAll((all) => all.flatMap((el) => {
      const boxes = [...el.querySelectorAll(".base")].map((b) => b.getBoundingClientRect());
      return boxes.slice(1).filter((b, i) => b.left < boxes[i]!.left && b.top < boxes[i]!.bottom);
    }).length);
    expect(overlaps, "lines of an equation do not touch").toBe(0);

    const pages = await tab.locator(".sheet").count();
    expect(pages).toBeGreaterThanOrEqual(10);
    const pdf = await tab.pdf({ preferCSSPageSize: true, printBackground: true });
    expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)!.length, size).toBe(pages);
    if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/long-${style}-${size}.pdf`, pdf);
  }
  expect(errors).toEqual([]);
});

test("Report turns short questions into headings, and is remembered", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await start(page);
  await bar(page).getByRole("button", { name: "Select all" }).click();
  await expect(bar(page)).toContainText("5 messages ticked", { timeout: 10_000 });
  await expect(bar(page)).toContainText("whole chat", { timeout: 10_000 });
  const [tab] = await Promise.all([page.context().waitForEvent("page"), bar(page).getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  await expect(tab.getByRole("radio", { name: "Chat" })).toBeChecked();
  if (process.env.SHOTS) await tab.screenshot({ path: `${process.env.SHOTS}/style-chat.png` });

  await tab.getByRole("radio", { name: "Chat" }).focus();
  await tab.keyboard.press("ArrowRight"); // works with the keyboard
  await expect(tab.getByRole("radio", { name: "Report" })).toBeChecked();
  const report = tab.locator(".as-report");
  await expect(report.getByRole("heading", { level: 2, name: "Work out the water it holds" })).toBeVisible();
  await expect(report.getByRole("heading", { level: 2, name: "And in winter?" })).toBeAttached();
  await expect(report.locator(".question:not(.short)")).toContainText("Keep it *cheap*."); // two lines: not a heading
  await expect(report.locator(".question img")).toHaveCount(1);
  expect(await cutOff(tab)).toEqual([]);
  if (process.env.SHOTS) {
    await tab.screenshot({ path: `${process.env.SHOTS}/style-report.png` });
    writeFileSync(`${process.env.SHOTS}/report-short.pdf`, await tab.pdf({ preferCSSPageSize: true, printBackground: true }));
  }

  await tab.getByLabel("Title").fill("How to plan, dig, plant and look after a small rain garden through all four seasons");
  await expect(report.locator("h1.long")).toBeVisible();
  await tab.reload();
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  await expect(tab.getByRole("radio", { name: "Report" })).toBeChecked();
  await tab.getByRole("radio", { name: "Chat" }).check({ force: true });
  await expect(tab.locator(".as-chat .question")).toHaveCount(3);
  await expect(tab.locator(".question [role=heading]")).toHaveCount(0);
});

test("asks before leaving a picture out, then marks it", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  await page.locator('[data-turn-key="t1"] .uploads img').last().evaluate((img: HTMLImageElement) => { img.src = "blob:https://chatgpt.com/gone"; });
  const answer = page.locator('[data-turn-key="t1"] [data-markdown-text-style]').last();
  await answer.scrollIntoViewIfNeeded();
  await answer.hover({ position: { x: 20, y: 10 } });
  await saveButton(page).click();
  await page.getByRole("button", { name: "Preview PDF" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("1 picture could not be saved");
  const [tab] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Preview without it" }).click()]);
  await expect(tab.locator(".missing")).toHaveText("Picture not included: my garden.png");
  await expect(tab.getByText("1 picture is missing.")).toBeVisible();
});

test("says what to do when the chat is closed", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  const tab = await preview(page, "t1");
  await page.close();
  await tab.reload();
  await expect(tab.getByRole("alert")).toContainText("This preview is no longer available");
});
