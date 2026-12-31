import { writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, saveButton, signedInChat, test } from "./support/chrome";
import { bar, start } from "./support/long-chat";
import { CHAT, cutOff, LONG, longChat, preview, words } from "./support/preview-page";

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
    const marks = [...LONG.matchAll(/\[[a-z]+\d*(_bold|_link)?\]/g)].map((m) => m[0]);
    expect([...found.text.matchAll(/\[[a-z]+\d*(_bold|_link)?\]/g)].map((m) => m[0]), size).toEqual(["[question]", ...marks]);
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

test("words in an equation are only words", async ({ open }) => {
  const tab = await preview(await open(signedInChat.replaceAll("V=A\\cdot d<", "V=2\\ \\text{hours}<"), CHAT), "t2");
  const word = tab.locator(".sheet .katex-html .text").first();
  await expect(word).toHaveText("hours");
  // The page has fields and buttons of its own, and their look must not reach into the document.
  expect(await word.evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopWidth, s.paddingLeft, s.minHeight, s.backgroundColor]; })).toEqual(["0px", "0px", "0px", "rgba(0, 0, 0, 0)"]);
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

test("fits the page beside a scroll bar that takes room", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  const tab = await preview(page, "t1");
  const spare = () => tab.locator("#desk").evaluate((desk) => desk.scrollWidth - desk.clientWidth);
  expect(await spare()).toBe(0); // before anything makes it measure again
  await tab.getByRole("radio", { name: "Report" }).check({ force: true });
  await expect(tab.locator(".as-report")).toBeVisible();
  expect(await spare()).toBe(0);
  for (const width of [1000, 800]) {
    await tab.setViewportSize({ width, height: 700 });
    await expect.poll(spare).toBe(0);
  }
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
