import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { expect, saveButton, saved, test } from "../tests/browser/support/chrome";
import { bar, CHAT } from "../tests/browser/support/long-chat";
import { demoChat } from "./demo-chat";

const out = (name: string) => resolve("store/images", name);
const [WIDTH, HEIGHT, STRIP] = [1280, 800, 84];
const FONT = "'Avenir Next', 'Segoe UI', system-ui, sans-serif";

/** Sets the window so that a picture of it fills the space under the caption. A larger `zoom` makes everything larger. */
const zoom = (page: Page, zoom: number) => page.setViewportSize({ width: Math.round(WIDTH / zoom), height: Math.round((HEIGHT - STRIP) / zoom) });

async function picture(page: Page, html: string, width: number, height: number, file: string, transparent = false) {
  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width, height });
  await sheet.setContent(`<style>*{box-sizing:border-box}html,body{margin:0;background:transparent}</style>${html}`);
  await sheet.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  await sheet.screenshot({ path: file, omitBackground: transparent });
  await sheet.close();
}

/** The real screen, with one line above it that says what it shows. */
async function shoot(page: Page, name: string, caption: string) {
  await page.waitForTimeout(300); // after the fade
  const { width, height } = page.viewportSize()!;
  const session = await page.context().newCDPSession(page);
  const { data } = (await session.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width, height, scale: WIDTH / width } })) as { data: string };
  await picture(page, `<div style="height:${STRIP}px;display:flex;align-items:center;padding:0 40px;background:#0b6480;color:#fff;font:600 32px/1 ${FONT};letter-spacing:-.01em">${caption}</div>
    <img src="data:image/png;base64,${data}" style="display:block;width:${WIDTH}px;height:${HEIGHT - STRIP}px">`, WIDTH, HEIGHT, out(name));
}

const answer = (page: Page, n: number) => page.locator(`[data-turn-key="turn${n}"] [data-markdown-text-style]`).last();
async function point(page: Page, n: number, top: number) {
  await page.locator(`[data-turn-key="turn${n}"] .bubble`).last().evaluate((el, y) => { document.querySelector("[data-app-action-timeline-scroll]")!.scrollTop += el.getBoundingClientRect().top - y; }, top);
  await page.waitForTimeout(250);
  await answer(page, n).hover({ position: { x: 20, y: 12 } });
}
async function report(page: Page, style: "Chat" | "Report") {
  await point(page, 4, 90);
  await saveButton(page).click();
  await page.getByRole("button", { name: "Choose several messages" }).click();
  await bar(page).getByRole("button", { name: "Select all" }).click();
  await expect(bar(page)).toContainText("whole chat", { timeout: 15_000 });
  const [tab] = await Promise.all([page.context().waitForEvent("page"), bar(page).getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 10_000 });
  await tab.getByRole("radio", { name: style }).check({ force: true });
  return tab;
}

test("1 save", async ({ open }) => {
  const page = await open(demoChat, CHAT);
  await zoom(page, 0.94);
  await point(page, 1, 78);
  await saveButton(page).click();
  await shoot(page, "1-save.png", "Point at an answer and save it");
});

test("2 preview", async ({ open }) => {
  const page = await open(demoChat, CHAT);
  const tab = await report(page, "Chat");
  await zoom(tab, 1.1);
  await shoot(tab, "2-preview.png", "See the exact pages before you save the PDF");
});

test("3 choose", async ({ open }) => {
  const page = await open(demoChat, CHAT);
  await zoom(page, 1.12);
  await point(page, 2, 78);
  await saveButton(page).click();
  await page.getByRole("button", { name: "Choose several messages" }).click();
  await expect(bar(page)).toContainText("2 messages ticked");
  await point(page, 2, 78);
  await shoot(page, "3-choose.png", "Tick several messages, or select the whole chat");
});

test("4 report", async ({ open }) => {
  const page = await open(demoChat, CHAT);
  const tab = await report(page, "Report");
  await zoom(tab, 1.1);
  await shoot(tab, "4-report.png", "Turn a chat into a report with a contents page");
});

test("5 markdown", async ({ open }) => {
  const page = await open(demoChat, CHAT);
  await point(page, 2, 78);
  await saveButton(page).click();
  await page.getByRole("switch", { name: "Include my question" }).uncheck();
  const file = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  const text = file.name.endsWith(".zip") ? Object.entries(unzipSync(file.bytes)).filter(([n]) => n.endsWith(".md")).map(([, b]) => strFromU8(b))[0]! : strFromU8(file.bytes);
  // The file as it was saved, in a plain text window.
  const viewer = await page.context().newPage();
  await zoom(viewer, 1.12);
  await viewer.setContent(`<style>*{box-sizing:border-box}body{margin:0;display:grid;grid-template-rows:auto 1fr;height:100vh;background:#fff;color:#17252d}h1{margin:0;padding:14px 40px;border-bottom:1px solid #ccd6da;background:#f4f6f6;font:600 15px/20px ${FONT}}pre{margin:0;padding:22px 40px;overflow:hidden;font:15.5px/23px ui-monospace,Menlo,monospace;white-space:pre-wrap}</style><h1></h1><pre></pre>`);
  await viewer.locator("h1").evaluate((el, t) => { el.textContent = t; }, file.name);
  await viewer.locator("pre").evaluate((el, t) => { el.textContent = t; }, text);
  await shoot(viewer, "5-markdown.png", "Clean Markdown that keeps equations and code");
});

/** The mark: a page between two crop marks. The same drawing makes the icon and the tile. */
const mark = (paper: string, corner: string, crop: string) => `<path d="M39 32h33l17 17v47H39z" fill="${paper}"/><path d="M72 32v17h17z" fill="${corner}"/><path d="M24 45V24h21M104 83v21H83" fill="none" stroke="${crop}" stroke-width="8"/>`;

test("icon and tile", async ({ open }) => {
  const page = await open(demoChat, CHAT);
  // 96 pixels of drawing and 16 of empty space on each side, as the store asks.
  await picture(page, `<svg width="128" height="128" viewBox="0 0 128 128" style="display:block"><g transform="translate(16 16) scale(.75)"><rect width="128" height="128" rx="26" fill="#0b6480"/>${mark("#fff", "#9bd3e6", "#9bd3e6")}</g></svg>`, 128, 128, resolve("public/icon/128.png"), true);
  await picture(page, `<svg width="440" height="280" viewBox="0 0 440 280" style="display:block"><rect width="440" height="280" fill="#0b6480"/>
    <rect x="42" y="66" width="150" height="54" rx="22" fill="#2795b8"/><path d="M66 86h102M66 101h66" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
    <g stroke="#6fc0d8" stroke-width="7" stroke-linecap="round"><path d="M42 148h134M42 168h150M42 188h112"/></g>
    <path d="M236 42h108l42 42v154H236z" fill="#fff"/><path d="M344 42v42h42z" fill="#9bd3e6"/>
    <path d="M258 82h58" stroke="#17252d" stroke-width="11"/><g stroke="#b4c3c9" stroke-width="7"><path d="M258 110h106M258 126h106M258 142h70"/></g><rect x="258" y="160" width="106" height="54" fill="#d8ebf1"/><path d="M258 214l34-34 22 20 18-14 32 28z" fill="#4c8a5c"/>
    <path d="M214 58V20h38M408 222v38h-38" fill="none" stroke="#9bd3e6" stroke-width="8"/></svg>`, 440, 280, out("tile-440x280.png"));
});
