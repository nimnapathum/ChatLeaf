import { strFromU8, unzipSync } from "fflate";
import { article, expect, saved, shot, test } from "./support/chrome";
import { cutOff } from "./support/preview-page";

const card = (page: import("@playwright/test").Page) => page.getByRole("dialog", { name: "Save this page" });

test("saves the article of an ordinary page, without what lies around it", async ({ site, toolbar }) => {
  const page = await site();
  await expect(page.locator("chatleaf-ui")).toHaveCount(0); // nothing runs there until it is asked for
  const before = await page.evaluate(() => document.body.outerHTML);
  const window = await toolbar(page, "any-popup");
  expect(window.text).toContain("How to dig a rain garden");
  await window.press("Save this page");
  await expect(card(page)).toBeVisible();
  await expect(card(page).getByRole("button", { name: "Preview PDF" })).toHaveCSS("background-color", "rgb(11, 100, 128)"); // our style works under the page's protection
  await shot(page, "any-card");
  const { name, bytes } = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  expect(name).toBe("How-to-dig-a-rain-garden.zip");
  const files = unzipSync(bytes);
  const text = strFromU8(files["How-to-dig-a-rain-garden.md"]!);
  if (process.env.SHOTS) (await import("node:fs")).writeFileSync(`${process.env.SHOTS}/any-page.md`, text);
  expect(Object.keys(files).filter((f) => f.startsWith("images/"))).toEqual(["images/01-A-finished-rain-garden.png", "images/02-Water-in-a-test-hole.png", "images/03-Depth-of-the-bed.svg"]);

  expect(text).toMatch(/^# How to dig a rain garden\n\nSaved from \[Fernbank Garden Studio\]\(https:\/\/garden\.example\/dig\?id=7\) on /);
  expect(text.match(/How to dig a rain garden/g)).toHaveLength(1);
  for (const kept of ["By Imogen Vale, 4 March", "The garden after one year", "**Start with the slope**", "## Find the place\n", "Call before you dig", "$" + "{\\displaystyle V=A\\cdot d}$, where the depth", "```python\narea = 12\ndepth = 0.2\nprint(area * depth)\n```",
    "**Plants for each zone**", "| Zone | Plants |  |\n| --- | --- | --- |\n| Bottom | Sedge | Wet feet |\n|  | Iris | Blue flowers |\n| Rim | Yarrow | Dry soil |", "### Will it bring mosquitoes?", "🌿", "What does it cost?", "Between 200 and 400",
    "*Not included: [Digging in ten minutes](https://video.example/embed/7)*", "Measured over three winters"]) expect(text).toContain(kept);
  for (const left of ["Home", "Share this", "Copy", "newsletter", "Reader one", "Read next", "Seven plants", "hidden offer", "cookies", "rights reserved", "Opens in a new", "![arrow"]) expect(text).not.toContain(left);
  expect(await page.evaluate(() => document.body.outerHTML)).toBe(before); // the page itself stays as it was
});

test("previews the page as a PDF, also after a second use, and copies it", async ({ site, toolbar }) => {
  const page = await site();
  for (const round of [1, 2]) {
    await (await toolbar(page)).press("Save this page");
    await expect(page.locator("chatleaf-ui")).toHaveCount(1);
    const [tab] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Preview PDF" }).click()]);
    await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
    await expect(tab.getByText("Link to the page")).toBeVisible();
    await expect(tab.getByRole("radio", { name: "Plain" })).toBeAttached();
    await expect(tab.locator(".sheet img")).toHaveCount(3);
    await expect(tab.locator("#notice")).toBeHidden();
    expect(await cutOff(tab)).toEqual([]);
    if (round === 1) await shot(tab, "any-preview");
    await tab.getByRole("radio", { name: "Report" }).check({ force: true });
    if (round === 1) await shot(tab, "any-report");
    await tab.close();
  }
  await (await toolbar(page)).press("Save this page");
  await page.getByRole("button", { name: "Copy with formatting" }).click();
  await expect(page.getByText("Copied with formatting")).toBeVisible();
  expect(await page.evaluate(async () => (await (await navigator.clipboard.read())[0]!.getType("text/html")).text())).toMatch(/<table[\s\S]*Yarrow/);
});

test("a part can be picked with the mouse, and nothing on the page is pressed", async ({ site, toolbar }) => {
  const page = await site(article.replace("</body>", '<script nonce="test">document.addEventListener("click", () => (document.title = "pressed"));</script></body>'));
  await (await toolbar(page)).press("Choose a part of it");
  await expect(page.getByText("Click the part you want")).toBeVisible();
  await page.mouse.move(500, 300);
  await page.mouse.wheel(0, 1300);
  const table = page.locator("td").first();
  await expect.poll(async () => (await table.boundingBox())!.y).toBeLessThan(700);
  const box = (await table.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 10);
  await shot(page, "any-pick");
  await page.mouse.click(box.x + 10, box.y + 10);
  await expect(card(page)).toContainText("1 table.");
  await expect(page).toHaveTitle(/^How to dig/);
  await shot(page, "any-picked");
  await card(page).getByRole("button", { name: "Larger part" }).click();
  await expect(card(page)).toContainText("1 code block");
  await card(page).getByRole("button", { name: "Smaller part" }).click();
  await expect(card(page)).toContainText("words and 1 table.");
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  expect(strFromU8(bytes)).toMatch(/on \d+ \w+ \d+\n\n---\n\n\*\*Plants for each zone\*\*\n\n\| Zone [\s\S]*Dry soil \|\n$/);
});

test("a part can be picked with the keyboard alone", async ({ site, toolbar }) => {
  const page = await site();
  await (await toolbar(page)).press("Choose a part of it");
  const size = () => page.locator("chatleaf-ui .size").textContent();
  await expect(page.getByText("Click the part you want")).toBeVisible();
  const all = await size();
  await page.keyboard.press("ArrowDown");
  await expect.poll(size).not.toBe(all);
  await page.keyboard.press("ArrowDown");
  const small = await size();
  await page.keyboard.press("ArrowRight");
  await expect.poll(size).not.toBe(small);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Escape");
  await expect(page.getByText("Click the part you want")).toBeHidden();
  await (await toolbar(page)).press("Choose a part of it");
  await page.keyboard.press("Enter");
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
});

test("asks before leaving a picture out, and says when a part is empty", async ({ site, toolbar }) => {
  const page = await site(article.replace("/hero.png", "/broken.png").replace("<h2>Work out", '<div id="blank" style="height:90px"></div><h2>Work out'));
  await (await toolbar(page)).press("Save this page");
  await page.getByRole("button", { name: "Save Markdown" }).click();
  await expect(page.getByText("1 picture could not be saved")).toBeVisible();
  const { bytes } = await saved(page, () => page.getByRole("button", { name: "Save without it" }).click());
  expect(strFromU8(unzipSync(bytes)["How-to-dig-a-rain-garden.md"]!)).toContain("*(Picture not included: A finished rain garden)*");
});


test("keeps the content when a page is mostly comments, and splits code with empty lines exactly", async ({ site, toolbar }) => {
  const talk = Array.from({ length: 6 }, (_, i) => `<div class="comment"><b>Reader ${i}</b><p>Reply number ${i}: we dug ours last spring, and the water is gone by the next evening.</p></div>`).join("");
  const code = (n: number) => `<pre><code>${Array.from({ length: 70 }, (_, i) => (i % (2 + n) ? `step_${n}_${i} = ${i}` : "")).join("\n")}</code></pre>`;
  const page = await site(`<!DOCTYPE html><title>Rain garden talk</title><h1>Rain garden talk</h1><main style="display:contents"><div class="layout-2-sidebars"><p>Who has dug one?</p>${talk}<div class="comment">${[1, 2, 3, 4].map(code).join("<p>And then:</p>")}</div></div></main><footer><p>All rights reserved.</p></footer>`);
  await (await toolbar(page)).press("Save this page");
  expect((await card(page).boundingBox())!.x).toBeGreaterThan(700); // at the edge, although the wrapper has no box
  const [tab] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  const text = (await tab.locator("#sheets").textContent())!;
  for (let i = 0; i < 6; i++) expect(text).toContain(`Reply number ${i}`);
  expect(text).not.toContain("rights reserved");
  for (const style of ["Plain", "Report"]) {
    await tab.getByRole("radio", { name: style }).check({ force: true });
    await expect(tab.locator("#sheets")).toHaveClass(style === "Plain" ? "as-chat" : "as-report");
    expect(await cutOff(tab), style).toEqual([]);
    expect((await tab.locator("#sheets").textContent())!.match(/step_\d_\d+/g)).toHaveLength(46 + 52 + 56 + 58);
  }
});
