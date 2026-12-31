import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { CODE, withCode } from "../browser/support/code-editor";
import { headings, longChat } from "../browser/support/long-chat";
import { expect, test } from "./firefox";

const chat = readFileSync("tests/fixtures/signed-in.html", "utf8");

test("saves an answer with its pictures", async ({ firefox }) => {
  await firefox.open(chat);
  await firefox.point("t1");
  await firefox.press("Save");
  await firefox.shot("fx-card");
  await firefox.press("Save Markdown");
  const { name, bytes } = await firefox.downloaded();
  expect(name).toBe("Rain-garden-plan.zip");
  const files = unzipSync(bytes);
  expect(Object.keys(files).filter((f) => f.startsWith("images/")).length).toBe(2);
  const text = strFromU8(files["Rain-garden-plan.md"]!);
  expect(text).toContain("**Size:** about **12 square metres**");
  expect(text).toMatch(/\| Sedge \| Wet feet \|/);
});

test("reads all of a long code block", async ({ firefox }) => {
  await firefox.open(await withCode(chat));
  await firefox.point("t2");
  await firefox.press("Save");
  await firefox.press("Save Markdown");
  const { bytes } = await firefox.downloaded();
  expect(/```javascript\n([\s\S]*?)\n```/.exec(strFromU8(bytes))?.[1]).toBe(CODE);
});

test("selects a whole chat", async ({ firefox }) => {
  await firefox.open(longChat);
  await firefox.point("turn60");
  await firefox.press("Save");
  await firefox.press("Choose several messages");
  await firefox.press("Select all");
  await expect.poll(() => firefox.words(".bar"), { timeout: 30_000 }).toContain("That is the whole chat.");
  await firefox.shot("fx-bar");
  await firefox.press("Save Markdown");
  const { bytes } = await firefox.downloaded();
  expect(headings(strFromU8(unzipSync(bytes)["Rain-garden-plan.md"]!))).toHaveLength(120);
});

test("previews in both styles, and the PDF has the same pages", async ({ firefox }) => {
  await firefox.open(await withCode(chat));
  await firefox.point("t2");
  await firefox.press("Save");
  await firefox.press("Choose several messages");
  await firefox.press("Select all");
  await expect.poll(() => firefox.words(".bar"), { timeout: 30_000 }).toContain("That is the whole chat.");
  await firefox.press("Preview PDF");
  await firefox.tab("/preview.html");
  await firefox.until(() => !!document.querySelector("#print:not(:disabled)"));
  for (const style of ["chat", "report"]) {
    await firefox.run((s) => { document.querySelector<HTMLInputElement>(`[name=style][value=${s}]`)!.click(); document.querySelector<HTMLInputElement>("[name=size][value=A4]")!.click(); }, style);
    await new Promise((r) => setTimeout(r, 1500));
    const found = await firefox.run(() => {
      const flows = [...document.querySelectorAll(".flow")];
      const low = (el: Element) => el.getBoundingClientRect();
      return {
        style: document.querySelector("#sheets")!.className,
        pages: flows.length,
        cut: flows.flatMap((f, i) => [...f.querySelectorAll("*")].filter((el) => !el.closest(".katex") && low(el).height && (low(el).bottom > low(f).bottom + 1.5 || low(el).right > low(f).right + 1.5)).map((el) => `${i + 1} ${el.tagName}.${el.className}`)),
        code: flows.flatMap((f) => [...f.querySelectorAll("pre")].map((p) => p.textContent)).join("").replace(/\n/g, ""),
        pictures: [...document.images].filter((i) => i.naturalWidth).length,
        way: document.querySelector("#way")!.textContent,
        contents: [...document.querySelectorAll(".contents .page")].map((p) => Number(p.textContent)),
      };
    });
    expect(found.style).toBe(`as-${style}`);
    expect(found.cut).toEqual([]);
    expect(found.code).toBe(CODE.replace(/\n/g, ""));
    expect(found.pictures).toBe(2);
    expect(found.way).toBe("Save to PDF");
    expect(found.contents.length).toBe(style === "report" ? 3 : 0);
    expect(found.contents.every((p) => p > 1 && p <= found.pages)).toBe(true);
    const pdf = await firefox.pdf();
    await firefox.shot(`fx-${style}`);
    if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/fx-${style}.pdf`, pdf);
    const file = join(tmpdir(), `chatleaf-${process.pid}-${style}.pdf`);
    writeFileSync(file, pdf);
    const pages = Number(/^Pages:\s+(\d+)/m.exec(execFileSync("pdfinfo", [file], { encoding: "utf8" }))![1]);
    rmSync(file);
    expect(pages).toBe(found.pages);
  }
  // The toolbar window. As a tab of its own, it finds no chat.
  await firefox.run(() => location.assign("/popup.html"));
  await firefox.until(() => document.querySelector("#state h2")?.textContent === "Open a chat");
  await firefox.shot("fx-popup");
});

test("changes the text in the preview", async ({ firefox }) => {
  await firefox.open(chat);
  await firefox.point("t1");
  await firefox.press("Save");
  await firefox.press("Preview PDF");
  await firefox.tab("/preview.html");
  await firefox.until(() => !!document.querySelector("#edit:not(:disabled)"));
  await firefox.run(() => document.querySelector<HTMLElement>("#edit")!.click());
  const end = (selector: string) => firefox.run((s) => {
    const el = document.querySelector(s)!;
    el.scrollIntoView({ block: "center" });
    const range = document.createRange();
    range.selectNodeContents(el);
    const box = [...range.getClientRects()].at(-1)!;
    return { x: box.right - 1, y: box.top + box.height / 2 };
  }, selector);
  const [ENTER, ESCAPE, BACKSPACE] = ["\uE007", "\uE00C", "\uE003"];
  const item = await end(".flow li [data-piece]");
  await firefox.click(item.x, item.y);
  await firefox.type(`${BACKSPACE} or autumn.${ENTER}Water it${ESCAPE}`);
  expect(await firefox.run(() => [...document.querySelectorAll(".flow li")].map((li) => li.textContent))).toEqual(["Plant in spring or autumn.", "Water it", "Mulch once a year."]);
  const cell = await end(".flow td");
  await firefox.click(cell.x, cell.y);
  await firefox.type("s");
  await firefox.shot("fx-edit");
  await firefox.run(() => document.querySelector<HTMLElement>("#tools button:last-child")!.click());
  await firefox.run(() => document.querySelector<HTMLElement>("#edit-done")!.click());
  const found = await firefox.run(() => ({ rows: document.querySelectorAll(".flow tr").length, left: document.querySelectorAll("[contenteditable], .chosen").length, all: document.querySelector("#sheets")!.textContent }));
  expect(found).toMatchObject({ rows: 2, left: 0 });
  expect(found.all).not.toContain("Sedge");
});

test("opens with the keyboard", async ({ firefox }) => {
  await firefox.open(chat);
  await firefox.point("t1");
  await firefox.shortcut();
  await expect.poll(() => firefox.words(".card")).toContain("Rain-garden-plan");
});

test("saves a Gemini answer", async ({ firefox }) => {
  await firefox.open(readFileSync("tests/fixtures/gemini.html", "utf8"), "https://gemini.google.com/app/0000000000000000");
  await firefox.point("aa01");
  await firefox.press("Save");
  await firefox.shot("fx-gemini");
  await firefox.press("Save Markdown");
  const files = unzipSync((await firefox.downloaded()).bytes);
  expect(Object.keys(files)).toHaveLength(3); // the text and two pictures
  expect(strFromU8(files["Rain-garden-plan.md"]!)).toContain("| **Sedge** | Wet feet |");
});

test("saves a Claude answer with its chart", async ({ firefox }) => {
  await firefox.open(readFileSync("tests/fixtures/claude.html", "utf8"), "https://claude.ai/chat/00000000-0000-0000-0000-000000000000");
  await firefox.point("claude");
  await firefox.press("Save");
  await firefox.shot("fx-claude");
  await firefox.press("Save Markdown");
  const files = unzipSync((await firefox.downloaded()).bytes);
  expect(Object.keys(files)).toHaveLength(5); // the text, three pictures and the chart
  expect(strFromU8(files["images/04-Rain-in-each-month.svg"]!)).toContain("rgb(44, 132, 219)");
  expect(strFromU8(files["Rain-garden-plan.md"]!)).toContain('area = 12\nfor month in range(3):\n    print(area * month)\n\nprint("done")\n');
});

test("saves an ordinary page from the toolbar, with its own look and as a formatted copy", async ({ firefox }) => {
  await firefox.visit(readFileSync("tests/fixtures/article.html", "utf8"), "https://garden.example/dig");
  expect(await firefox.run(() => document.querySelector("chatleaf-ui") === null)).toBe(true);
  await firefox.toolbar("Save this page");
  await expect.poll(() => firefox.words(".card")).toContain("3 pictures, 1 table, 1 code block and 1 equation.");
  expect(await firefox.run(() => getComputedStyle(document.querySelector("chatleaf-ui")!.shadowRoot!.querySelector(".preview")!).backgroundColor)).toBe("rgb(11, 100, 128)");
  await firefox.shot("fx-page");
  await firefox.press("Copy with formatting");
  await expect.poll(() => firefox.words(".message")).toContain("Copied with formatting");
  await firefox.toolbar("Choose a part of it");
  await expect.poll(() => firefox.words(".bar")).toContain("Click the part you want");
  await firefox.press("Cancel");
  await firefox.toolbar("Save this page");
  await firefox.press("Save Markdown");
  const { name, bytes } = await firefox.downloaded();
  expect(name).toBe("How-to-dig-a-rain-garden.zip");
  const text = strFromU8(unzipSync(bytes)["How-to-dig-a-rain-garden.md"]!);
  expect(text).toContain("|  | Iris | Blue flowers |");
  expect(text).toContain("print(area * depth)\n```");
  expect(text).not.toMatch(/newsletter|Reader one|Read next/);
  await firefox.toolbar("Save this page");
  await firefox.press("Preview PDF");
  await firefox.tab("/preview.html");
  await firefox.until(() => !!document.querySelector("#print:not(:disabled)"));
  await firefox.run(() => {
    document.querySelector<HTMLDetailsElement>("#look")!.open = true;
    document.querySelector<HTMLInputElement>("[name=look-text][value='1.15']")!.click();
    document.querySelector<HTMLInputElement>("[name=look-colour][value='#1b7044']")!.click();
  });
  await firefox.until(() => getComputedStyle(document.querySelector(".doc-head h1")!).color === "rgb(27, 112, 68)" && document.querySelectorAll(".sheet img").length === 3);
  await firefox.shot("fx-look");
});
