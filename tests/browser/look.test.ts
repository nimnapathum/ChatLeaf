import type { Page } from "@playwright/test";
import { expect, shot, signedInChat, test } from "./support/chrome";
import { CHAT, cutOff, longChat, preview } from "./support/preview-page";

test.describe.configure({ timeout: 45_000 });

const LOGO = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><rect width="1200" height="400" fill="#1b7044"/><circle cx="200" cy="200" r="120" fill="#fff"/><script>parent.hacked=1</script></svg>');
const count = (tab: Page) => tab.locator(".sheet").count();
const pagesIn = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g)?.length;

test("your own font, size, margins, colour, name and logo show, and are remembered", async ({ open }) => {
  const page = await open(signedInChat, CHAT);
  let tab = await preview(page, "t1");
  await expect(tab.getByLabel("Font")).toBeHidden(); // out of the way until someone wants it
  await tab.getByText("Your own look").click();
  await tab.getByLabel("Font").selectOption("classic");
  await tab.getByRole("radio", { name: "Large" }).check();
  await tab.getByRole("radio", { name: "Wide" }).check();
  await tab.getByTitle("Green").click();
  await tab.getByLabel("Your name or company").fill("Fernbank Garden Studio");
  await tab.getByLabel("Logo", { exact: true }).setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: LOGO });
  const sheet = tab.locator(".sheet").first();
  const check = async (t: Page) => {
    const first = t.locator(".sheet").first();
    await expect(first.locator(".letterhead")).toHaveText("Fernbank Garden Studio");
    await expect(first.locator(".letterhead img")).toHaveAttribute("src", /^data:image\/png;base64,/);
    await expect(t.locator(".letterhead")).toHaveCount(1);
    await expect(first).toHaveCSS("font-family", /^"Times New Roman"/);
    await expect(first).toHaveCSS("font-size", "16.675px");
    await expect(first).toHaveCSS("padding-left", "116px");
    await expect(first.locator(".doc-head h1")).toHaveCSS("color", "rgb(27, 112, 68)");
    expect(await cutOff(t)).toEqual([]);
  };
  await check(tab);
  await shot(tab, "look-chat");
  await tab.locator(".styles label").nth(1).click();
  await expect(sheet).toHaveCSS("padding-left", "144px");
  await expect(sheet).toHaveCSS("font-family", /^"Times New Roman"/);
  await shot(tab, "look-report");
  await tab.locator(".styles label").nth(0).click();
  await tab.close();

  tab = await preview(page, "t1");
  await check(tab);
  await expect(tab.getByLabel("Font")).toBeVisible(); // open, because something is set
  await tab.getByRole("button", { name: "Remove" }).click();
  await expect(tab.locator(".letterhead img")).toHaveCount(0);
  await tab.getByRole("button", { name: "Use the usual look" }).click();
  await expect(tab.locator(".letterhead")).toHaveCount(0);
  await expect(tab.locator(".sheet").first()).toHaveCSS("padding-left", "76px");
  await expect(tab.getByLabel("Your name or company")).toHaveValue("");
});

test("a light colour is made dark enough to read, and a wrong logo file is explained", async ({ open }) => {
  const tab = await preview(await open(signedInChat, CHAT), "t1");
  await tab.getByText("Your own look").click();
  await tab.getByLabel("Pick your own colour").fill("#ffe600");
  await expect(tab.getByRole("radio", { name: "Your own colour" })).toBeChecked();
  const h1 = tab.locator(".doc-head h1");
  await expect(h1).not.toHaveCSS("color", "rgb(29, 34, 37)");
  const [r, g, b] = (await h1.evaluate((el) => getComputedStyle(el).color)).match(/\d+/g)!.map((n) => Number(n) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)).toBeGreaterThanOrEqual(4.5);
  await tab.getByLabel("Logo", { exact: true }).setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
  await expect(tab.getByText("This picture could not be opened. Try a PNG or JPEG file.")).toBeVisible();
});

for (const [name, font, text, margins, style] of [["large and wide, Typewriter, Report", "typewriter", 1.15, "wide", "report"], ["small and narrow, Classic, Chat", "classic", 0.9, "narrow", "chat"], ["large and narrow, Plain, Chat", "plain", 1.15, "narrow", "chat"]] as const) {
  test(`nothing is lost or cut off when ${name}`, async ({ open }) => {
    const page = await open(longChat, CHAT);
    const tab = await preview(page, "t2");
    const marks = () => tab.locator("#sheets").evaluate((el) => [...new Set(el.textContent!.match(/\[[a-z]+\d*(_bold|_link)?\]/g))].sort());
    const before = await marks();
    expect(before.length).toBeGreaterThan(100);
    await tab.evaluate(([look, choices]) => {
      localStorage.setItem("look", look!);
      localStorage.setItem("choices", choices!);
    }, [JSON.stringify({ font, text, margins, colour: "#86297a", name: "Fernbank" }), JSON.stringify({ style })]);
    await tab.reload();
    await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 15_000 });
    expect(await marks()).toEqual(before);
    expect(await cutOff(tab)).toEqual([]);
    expect(pagesIn(await tab.pdf({ preferCSSPageSize: true, printBackground: true }))).toBe(await count(tab));
  });
}
