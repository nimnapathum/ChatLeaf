import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, saveButton, test } from "../tests/browser/support/chrome";
import { bar } from "../tests/browser/support/long-chat";
import { tidesChat } from "./tides-chat";

/**
 * The images in the README. Every page and panel in them is a picture of the real extension at work on an invented
 * chat; only their arrangement is made here. They are twice as large as they are shown, so they stay sharp.
 */
const out = (name: string) => resolve("docs/images", `${name}.png`);
const CHAT = "/c/67a1f0c2-3b58-800e-9d14-5c2e8f7ab310";
const FONT = "'Avenir Next', 'Segoe UI', system-ui, sans-serif";
const [DEEP, SEA, FOAM] = ["#0a3d50", "#0b6480", "#9bd3e6"];
mkdirSync(resolve("docs/images"), { recursive: true });

const photo = async (what: Locator | Page) => `data:image/png;base64,${(await what.screenshot()).toString("base64")}`;
const mark = (size: number) => `<svg width="${size}" height="${size}" viewBox="20 20 88 88" style="display:block"><path d="M39 32h33l17 17v47H39z" fill="#fff"/><path d="M72 32v17h17z" fill="${FOAM}"/><path d="M24 45V24h21M104 83v21H83" fill="none" stroke="${FOAM}" stroke-width="8"/></svg>`;
/** A finished page as a sheet of paper. */
const sheet = (src: string, left: number, top: number, width: number, turn = 0) => `<img class="sheet" src="${src}" style="left:${left}px;top:${top}px;width:${width}px;transform:rotate(${turn}deg)">`;
const crops = (left: number, top: number, width: number, height: number, colour: string) => `<svg class="at" style="left:${left - 16}px;top:${top - 16}px" width="${width + 32}" height="${height + 32}" fill="none" stroke="${colour}" stroke-width="2.5"><path d="M2 24V2H24M${width + 8} 2H${width + 30}V24M2 ${height + 8}V${height + 30}H24M${width + 8} ${height + 30}H${width + 30}V${height + 8}"/></svg>`;

async function compose(page: Page, name: string, width: number, height: number, ground: string, html: string) {
  const board = await page.context().newPage();
  await board.setViewportSize({ width, height });
  await board.setContent(`<style>*{box-sizing:border-box}html,body{margin:0;background:transparent}
    main{position:relative;width:${width}px;height:${height}px;overflow:hidden;border-radius:16px;background:${ground};font-family:${FONT};-webkit-font-smoothing:antialiased}
    .at,.sheet,.piece{position:absolute;display:block}.sheet{box-shadow:0 1px 2px rgb(6 32 43/.25),0 18px 40px rgb(6 32 43/.28)}
    .piece{border-radius:12px;box-shadow:0 1px 2px rgb(6 32 43/.2),0 16px 44px rgb(6 32 43/.34)}</style><main>${html}</main>`);
  await board.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  await board.screenshot({ path: out(name), omitBackground: true });
  await board.close();
}

const answer = (page: Page, n: number) => page.locator(`[data-turn-key="turn${n}"] [data-markdown-text-style]`).last();
async function point(page: Page, n: number, top: number) {
  await page.locator(`[data-turn-key="turn${n}"] .bubble`).last().evaluate((el, y) => { document.querySelector("[data-app-action-timeline-scroll]")!.scrollTop += el.getBoundingClientRect().top - y; }, top);
  await page.waitForTimeout(250);
  await answer(page, n).hover({ position: { x: 20, y: 12 } });
}
/** The preview of the whole chat, wide enough to show its pages at full size. */
async function whole(page: Page) {
  await point(page, 4, 90);
  await saveButton(page).click();
  await page.getByRole("button", { name: "Choose several messages" }).click();
  await bar(page).getByRole("button", { name: "Select all" }).click();
  await expect(bar(page)).toContainText("whole chat", { timeout: 15_000 });
  const [tab] = await Promise.all([page.context().waitForEvent("page"), bar(page).getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 10_000 });
  await tab.setViewportSize({ width: 1400, height: 1200 });
  return tab;
}
async function style(tab: Page, name: string) {
  await tab.getByRole("radio", { name }).check({ force: true });
  await tab.waitForTimeout(400); // the pages are made again
}
async function pages(tab: Page) {
  const found: string[] = [];
  for (const one of await tab.locator(".sheet").all()) found.push(await photo(one));
  return found;
}

test("hero", async ({ open }) => {
  const page = await open(tidesChat, CHAT);
  await point(page, 1, 78);
  await saveButton(page).click();
  await page.waitForTimeout(300);
  // From the little page in the card down to its buttons.
  const card = (await page.getByRole("dialog").boundingBox())!;
  const markdown = (await page.getByRole("button", { name: "Save Markdown" }).boundingBox())!;
  const bottom = markdown.y + markdown.height + 18;
  const piece = `data:image/png;base64,${(await page.screenshot({ clip: { x: card.x + 1, y: bottom - 262, width: card.width - 2, height: 262 } })).toString("base64")}`;
  await page.keyboard.press("Escape");
  const tab = await whole(page);
  await style(tab, "Report");
  const [contents, first, second] = await pages(tab);
  await compose(page, "hero", 1000, 540, DEEP, `
    <div class="at" style="left:48px;top:46px;display:flex;align-items:center;gap:12px;color:#fff;font-size:25px;font-weight:600;letter-spacing:-.01em">${mark(34)}ChatLeaf</div>
    <h1 class="at" style="left:48px;top:116px;width:340px;margin:0;color:#fff;font-size:43px;line-height:1.08;font-weight:600;letter-spacing:-.022em">Turn AI chats into documents</h1>
    ${sheet(contents!, 420, 92, 330, -5)}${sheet(second!, 700, 60, 330, 5)}${sheet(first!, 520, 44, 382)}${crops(520, 44, 382, 540, FOAM)}
    <img class="piece" src="${piece}" style="left:48px;top:252px;width:322px">`);
});

test("styles", async ({ open }) => {
  const page = await open(tidesChat, CHAT);
  const tab = await whole(page);
  await style(tab, "Chat");
  const [chat] = await pages(tab);
  await style(tab, "Report");
  const [, report] = await pages(tab);
  await compose(page, "styles", 1000, 600, "#d5dde0", `${sheet(chat!, 62, 48, 414)}${crops(62, 48, 414, 585, SEA)}${sheet(report!, 524, 48, 414)}${crops(524, 48, 414, 585, SEA)}`);
});

test("save", async ({ open }) => {
  const page = await open(tidesChat, CHAT);
  await page.setViewportSize({ width: 1240, height: 770 });
  await point(page, 1, 84);
  await saveButton(page).click();
  await page.waitForTimeout(300);
  await compose(page, "save", 1000, 620, "#fff", `<img src="${await photo(page)}" style="display:block;width:1000px"><div class="at" style="inset:0;border:1px solid #c4d0d5;border-radius:16px"></div>`);
});

/** What else is in the binder: an answer from another chat, and a page of an invented website. */
const PARTS = [
  { title: "Rock pools for beginners", sourceName: "Claude", sourceUrl: "https://claude.ai/chat/2b7c41de-90aa-4c1e-8f35-71d0c6e2a9b4", html: `<p>Start at the top of the beach and work down. Each level is home to different animals, because each spends a different time dry.</p><table><thead><tr><th>Level</th><th>Dry for</th><th>Look for</th></tr></thead><tbody><tr><td>Upper shore</td><td>Most of the day</td><td>Limpets, periwinkles</td></tr><tr><td>Middle shore</td><td>About half the day</td><td>Mussels, beadlet anemones</td></tr><tr><td>Lower shore</td><td>Only at spring tides</td><td>Starfish, sea urchins</td></tr></tbody></table><p>Put every stone back the way it lay. Its underside is somebody's roof.</p>` },
  { title: "How to read a tide table", sourceName: "Shore Notebook", sourceUrl: "https://shore.example/tide-table", html: `<p>A tide table gives the time and height of each high and low water at one harbour.</p><h2>Three things to check</h2><ul><li>The harbour: times can differ by hours along one coast.</li><li>The clock: many tables leave out summer time.</li><li>The height: the lowest figures of the month are the spring tides.</li></ul><h2>The rule of twelfths</h2><p>The sea does not fall evenly. In six hours it drops by one, two, three, three, two and one twelfths of the whole.</p>` },
];

test("binder", async ({ open, extensionId }) => {
  const page = await open(tidesChat, CHAT);
  await point(page, 1, 78);
  await saveButton(page).click();
  await page.getByRole("button", { name: "Add to binder" }).click();
  await expect(page.getByText("Added to your binder")).toBeVisible({ timeout: 10_000 });
  const tab = await page.context().newPage();
  await tab.goto(`chrome-extension://${extensionId.id}/popup.html`);
  for (const [i, { html, ...part }] of PARTS.entries()) await tab.evaluate(({ part, html, i }) => (globalThis as any).chrome.runtime.sendMessage({ type: "bind", part: { ...part, id: `part-${i}`, savedAt: new Date().toISOString(), sections: [{ id: "1", kind: "content", html, omitted: [] }], linked: {}, pictures: [] } }), { part, html, i });
  await tab.setViewportSize({ width: 1400, height: 1200 });
  await tab.goto(`chrome-extension://${extensionId.id}/preview.html?binder`);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 10_000 });
  await tab.getByRole("textbox", { name: "Title" }).fill("A day at the shore");
  await tab.getByLabel("Each part on a new page").check();
  await tab.waitForTimeout(600);
  const found = await pages(tab);
  await tab.setViewportSize({ width: 1400, height: 2000 }); // no scroll bar beside the list
  await tab.waitForTimeout(200);
  const box = (await tab.locator("#parts").boundingBox())!;
  const rows = (await tab.locator("#part-list").boundingBox())!;
  const clip = { x: box.x - 20, y: box.y - 14, width: box.width + 40, height: rows.y + rows.height - box.y + 26 };
  const panel = `data:image/png;base64,${(await tab.screenshot({ clip })).toString("base64")}`;
  await compose(page, "binder", 1000, 540, "#d5dde0", `${[0, 1, 2].map((i) => sheet(found[i]!, 420 + i * 188, 56 + i * 26, 330)).join("")}
    <img class="piece" src="${panel}" style="left:48px;top:142px;width:326px">`);
});
