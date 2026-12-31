import { strFromU8, unzipSync } from "fflate";
import type { Page } from "@playwright/test";
import { claudeChat, expect, saveButton, saved, shot, test } from "./support/chrome";
import { bar, headings } from "./support/long-chat";

const CLAUDE = "https://claude.ai/chat/00000000-0000-0000-0000-000000000000";
const point = async (page: Page) => {
  await page.locator('[data-testid="assistant-message"] [data-reply-words]').last().hover({ position: { x: 20, y: 10 } });
  await saveButton(page).click();
};

test("saves a Claude answer with its pictures and chart", async ({ open }) => {
  const page = await open(claudeChat, CLAUDE);
  await point(page);
  await shot(page, "claude-card");
  const { name, bytes } = await saved(page, () => page.getByRole("button", { name: "Save Markdown" }).click());
  expect(name).toBe("Rain-garden-plan.zip");
  const files = unzipSync(bytes);
  expect(Object.keys(files)).toEqual(["Rain-garden-plan.md", "images/01-my-garden.png", "images/02-garden-example.png", "images/03-stones-example.png", "images/04-Rain-in-each-month.svg"]);
  const text = strFromU8(files["Rain-garden-plan.md"]!);
  expect(text.slice(text.indexOf("**You:**"))).toBe(`**You:**

![my garden.png](images/01-my-garden.png)

Plan a rain garden for a small yard.  
Keep it \\*cheap\\*.

I live in the hills.

---

**Claude:**

*Not included: Thought about slopes and soil*

Dig a shallow bed where water already collects.

![garden.example](images/02-garden-example.png)

![stones.example](images/03-stones-example.png)

[Pictures from the web](https://search.example/rain)

**Rain in each month**

![Rain in each month](images/04-Rain-in-each-month.svg)

Millimetres, in the hills

**Size:** about *12 square metres*.

| Plant | Likes |
| --- | --- |
| Sedge | Wet feet |
| Yarrow | Dry edges |

**Source:** [the garden guide](https://garden.example/guide)

\`\`\`python
area = 12
for month in range(3):
    print(area * month)

print("done")
\`\`\`

**Water:** $V = A \\cdot d^2$

> Water never lies.

- Plant in **spring**
- Mulch once a year
`);
  const chart = strFromU8(files["images/04-Rain-in-each-month.svg"]!);
  expect(chart).toContain("rgb(44, 132, 219)"); // the colour from the page's style sheet
  expect(chart).not.toContain("var(");
});

test("previews a Claude chat from dark mode, with a chart that can be read", async ({ open }) => {
  const page = await open(claudeChat.replace("<html", '<html class="dark"'), CLAUDE);
  await point(page);
  const [tab] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("button", { name: "Preview PDF" }).click()]);
  await expect(tab.getByRole("button", { name: "Save as PDF" })).toBeEnabled({ timeout: 8_000 });
  await expect(tab.locator(".missing")).toHaveCount(0);
  const pageOf = (selector: string) => tab.locator(selector).first().evaluate((el) => el.closest(".sheet")!.getAttribute("aria-label"));
  expect(await pageOf('strong:text-is("Rain in each month")')).toBe(await pageOf('img[alt="Rain in each month"]')); // its title stays with it
  await tab.getByText("Rain in each month").first().scrollIntoViewIfNeeded();
  await shot(tab, "claude-preview");
});

test("selects a whole Claude chat that keeps only a few messages on the page", async ({ open }) => {
  test.setTimeout(45_000);
  const page = await open(claudeChat, `${CLAUDE}?messages=60`);
  await point(page);
  await page.getByRole("button", { name: "Choose several messages" }).click();
  await bar(page).getByRole("button", { name: "Select all" }).click();
  await expect(bar(page)).toContainText("That is the whole chat.", { timeout: 35_000 });
  await expect(bar(page)).toContainText("60 messages ticked");
  await shot(page, "claude-bar");
  const { bytes } = await saved(page, () => bar(page).getByRole("button", { name: "Save Markdown" }).click());
  expect(headings(strFromU8(bytes))).toEqual(Array.from({ length: 60 }, (_, i) => `${i % 2 ? "a" : "q"}${(i >> 1) + 1}`));
});

test("knows a Claude answer that is still being written", async ({ open, popup }) => {
  await open(claudeChat.replace('data-is-streaming="false"', 'data-is-streaming="true"'), CLAUDE);
  await expect((await popup()).getByRole("status")).toContainText("as soon as Claude has finished writing");
});
