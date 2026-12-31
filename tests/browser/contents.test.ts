import { writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, saveButton, signedInChat, test } from "./support/chrome";
import { bar, CHAT, longChat, start } from "./support/long-chat";

test.describe.configure({ timeout: 45_000 });

async function previewAll(page: Page, count: number) {
  await start(page);
  await bar(page).getByRole("button", { name: "Select all" }).click();
  await expect(bar(page)).toContainText(`${count} messages ticked`, { timeout: 25_000 });
  await expect(bar(page)).toContainText("whole chat", { timeout: 10_000 });
  const [tab] = await Promise.all([page.context().waitForEvent("page"), bar(page).getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 15_000 });
  return tab;
}
const choice = (tab: Page) => tab.getByLabel("Contents with page numbers");
const report = (tab: Page) => tab.getByRole("radio", { name: "Report" }).check({ force: true });

/** What the contents say, and where the questions really are. */
const compare = (tab: Page) => tab.evaluate(() => {
  const sheets = [...document.querySelectorAll(".sheet")];
  const links = [...document.querySelectorAll<HTMLAnchorElement>(".contents a")];
  return {
    listed: links.map((a) => [a.querySelector(".entry")!.textContent, Number(a.querySelector(".page")!.textContent)]),
    real: links.map((a) => {
      const all = document.querySelectorAll(a.getAttribute("href")!);
      const sheet = all[0]!.closest(".sheet")!;
      return [all.length, sheets.indexOf(sheet) + 1, Number(/^\d+/.exec(sheet.querySelector("footer span:last-child")!.textContent!)![0])];
    }),
    contentsPages: sheets.filter((s) => s.querySelector(".contents")).length,
    mixed: sheets.filter((s) => s.querySelector(".contents") && s.querySelector(".question")).length,
    tooLow: links.filter((a) => a.getBoundingClientRect().bottom > a.closest(".flow")!.getBoundingClientRect().bottom + 0.5).length,
  };
});

/** Where the links of the PDF lead: the page number of each, read from the file itself. */
function linksIn(pdf: Buffer): number[] {
  const text = pdf.toString("latin1");
  const object = (id: string) => new RegExp(`(?:^|\\n)${id} 0 obj([\\s\\S]*?)endobj`).exec(text)?.[1] ?? "";
  const pages: string[] = [];
  const walk = (id: string) => {
    const body = object(id);
    const kids = /\/Kids\s*\[([^\]]*)\]/.exec(body)?.[1];
    if (/\/Type\s*\/Pages/.test(body) && kids) for (const m of kids.matchAll(/(\d+) 0 R/g)) walk(m[1]!);
    else pages.push(id);
  };
  walk(/\/Pages (\d+) 0 R/.exec(text)![1]!);
  const target = (dest: string) => pages.indexOf(/\[\s*(\d+) 0 R/.exec(dest)?.[1] ?? "") + 1;
  return [...text.matchAll(/\/Dest\s*(\/[^\s/>\]]+|\[[^\]]*\])/g)].map(([, dest]) => {
    if (dest!.startsWith("[")) return target(dest!);
    return target(new RegExp(`${dest!.replace(/[.*+?^${}()|\\]/g, "\\$&")}\\s*(\\[[^\\]]*\\])`).exec(text)?.[1] ?? "");
  });
}

test("Report lists the questions with the right page numbers, on screen and in the PDF", async ({ open }) => {
  const tab = await previewAll(await open(longChat, CHAT), 120);
  await expect(choice(tab)).toBeHidden(); // Chat has no contents
  await report(tab);
  await expect(choice(tab)).toBeChecked();
  for (const size of ["A4", "Letter"] as const) {
    await tab.getByText(size, { exact: true }).click();
    await expect(tab.locator(".sheet").first()).toHaveAttribute("data-size", size);
    const found = await compare(tab);
    expect(found.listed.map(([text]) => text)).toEqual(Array.from({ length: 60 }, (_, i) => `Question ${i + 1}?`));
    expect(found.real).toEqual(found.listed.map(([, page]) => [1, page, page]));
    expect(found.contentsPages).toBeGreaterThan(1); // 60 entries do not fit on one page
    expect(found.mixed).toBe(0);
    expect(found.tooLow).toBe(0);
    const pdf = await tab.pdf({ preferCSSPageSize: true, printBackground: true });
    if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/contents-${size}.pdf`, pdf);
    expect(linksIn(pdf)).toEqual(found.listed.map(([, page]) => page));
  }

  // A click goes to the question, and the preview can still be reloaded.
  const address = tab.url();
  await tab.getByRole("link", { name: /^Question 40\?, page \d+$/ }).click();
  await expect(tab.locator("#question-40")).toBeInViewport();
  expect(tab.url()).toBe(address);
});

test("the contents can be left out, and that is remembered", async ({ open }) => {
  const tab = await previewAll(await open(signedInChat, CHAT), 5);
  await report(tab);
  await expect(tab.getByRole("heading", { name: "Contents" })).toBeVisible();
  const entries = tab.locator(".contents .entry");
  await expect(entries).toHaveCount(3);
  await expect(entries.filter({ hasText: "Keep it *cheap*." })).toHaveCount(1);
  await expect(entries.filter({ hasText: "And in winter?" })).toHaveCount(1);
  if (process.env.SHOTS) {
    await tab.screenshot({ path: `${process.env.SHOTS}/contents.png` });
    writeFileSync(`${process.env.SHOTS}/contents-short.pdf`, await tab.pdf({ preferCSSPageSize: true, printBackground: true }));
  }
  await tab.getByLabel("Title").fill("My garden"); // drawn again, still numbered
  await expect(tab.locator(".doc-head h1")).toHaveText("My garden");
  const again = await compare(tab);
  expect(again.real).toEqual(again.listed.map(([, page]) => [1, page, page]));

  await choice(tab).uncheck();
  await expect(tab.locator(".contents")).toHaveCount(0);
  await expect(tab.locator(".sheet").first().locator(".question")).not.toHaveCount(0);
  await tab.reload();
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  await expect(choice(tab)).not.toBeChecked();
  await tab.getByRole("radio", { name: "Chat" }).check({ force: true });
  await expect(choice(tab)).toBeHidden();
  await expect(tab.getByLabel("Date saved")).toBeVisible();
});

test("one question has no contents, and long or picture questions get a useful entry", async ({ open }) => {
  const long = `Please compare ${"these plants and their roots ".repeat(12)}today`;
  const page = await open(signedInChat.replaceAll("Work out the water it holds", long), CHAT);
  await page.locator('[data-turn-key="t2"] [data-markdown-text-style]').last().hover({ position: { x: 10, y: 10 } });
  await saveButton(page).click();
  const [one] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(one.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  await report(one);
  await expect(one.locator("#sheets")).toHaveClass("as-report");
  await expect(choice(one)).toBeHidden();
  await expect(one.locator(".contents")).toHaveCount(0);
  await one.close();

  await page.reload();
  // The first question keeps only its picture.
  await page.locator('[data-turn-key="t1"] .bubble').evaluateAll((all) => all.forEach((el) => el.querySelectorAll(".whitespace-pre-wrap").forEach((t) => t.remove())));
  const tab = await previewAll(page, 5);
  await expect(tab.locator(".contents .entry").first()).toHaveText("Question with a picture");
  const entry = await tab.locator(".contents .entry").nth(1).textContent();
  expect(entry).toMatch(/^Please compare these plants .*[a-z]…$/);
  expect(entry!.length).toBeLessThanOrEqual(121);
  if (process.env.SHOTS) await tab.screenshot({ path: `${process.env.SHOTS}/contents-long.png` });
});
