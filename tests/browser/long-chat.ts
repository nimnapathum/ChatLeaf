import type { Page } from "@playwright/test";
import { expect, saveButton, signedInChat } from "./chrome";

export const CHAT = "/c/00000000-0000-0000-0000-000000000000";
export const TURNS = 60;

/**
 * A chat of 60 questions and answers that behaves like the real one: only the turns near the screen
 * are on the page, the others are removed completely, and their pictures stop working.
 */
export const longChat = signedInChat.replace("<script>", `<script>
  {
    const list = document.querySelector("[data-chatgpt-conversation-selection-target] .flex.flex-col");
    const pattern = [...list.querySelectorAll(":scope > [data-virtualized-turn]")][1].cloneNode(true);
    list.replaceChildren();
    const heights = Array.from({ length: ${TURNS} }, (_, i) => 420 + (i * 137) % 500);
    const scroller = document.querySelector("[data-app-action-timeline-scroll]");
    const [above, below] = [document.createElement("div"), document.createElement("div")];
    list.append(above, below);
    const live = new Map();
    const make = (i) => {
      const el = pattern.cloneNode(true), n = i + 1;
      el.style.cssText = "margin:0;overflow:hidden;height:" + heights[i] + "px";
      el.innerHTML = el.innerHTML.replaceAll("t2", "turn" + n);
      el.querySelector(".whitespace-pre-wrap").textContent = "Question " + n + "?";
      el.querySelector("[data-markdown-text-style]").innerHTML = "<p>Answer <strong>" + n + "</strong>.</p>" + (n % 10 ? "" : '<button><img alt="picture ' + n + '" width="200" height="120"></button>');
      const img = el.querySelector("img");
      if (img) setTimeout(() => {
        const c = Object.assign(document.createElement("canvas"), { width: 200, height: 120 }), x = c.getContext("2d");
        x.fillStyle = "hsl(" + n * 6 + " 50% 50%)"; x.fillRect(0, 0, 200, 120);
        c.toBlob((b) => { img.src = URL.createObjectURL(b); });
      }, 40);
      return el;
    };
    window.draw = () => {
      const total = heights.reduce((a, b) => a + b, 0);
      const top = total + 110 - scroller.clientHeight + scroller.scrollTop;
      let y = 0, first = -1, last = -1;
      heights.forEach((h, i) => { if (y + h > top - 500 && y < top + scroller.clientHeight + 500) { if (first < 0) first = i; last = i; } y += h; });
      for (const [i, el] of live) if (i < first || i > last) { el.querySelectorAll("img").forEach((img) => URL.revokeObjectURL(img.src)); el.remove(); live.delete(i); }
      for (let i = first; i <= last; i++) if (!live.has(i)) {
        const el = make(i); live.set(i, el);
        const next = [...live.keys()].filter((k) => k > i).sort((a, b) => a - b)[0];
        list.insertBefore(el, next === undefined ? below : live.get(next));
      }
      above.style.height = heights.slice(0, first).reduce((a, b) => a + b, 0) + "px";
      below.style.height = heights.slice(last + 1).reduce((a, b) => a + b, 0) + "px";
    };
    scroller.addEventListener("scroll", draw);
    draw();
  }
</script><script>`);

export const tick = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });
export const bar = (page: Page) => page.getByRole("region", { name: "Save the ticked messages" });
export const start = async (page: Page) => {
  await page.locator("[data-turn-key]:has([data-chatgpt-selection-message-id]) [data-markdown-text-style]").last().hover({ position: { x: 10, y: 10 } });
  await saveButton(page).click();
  await page.getByRole("button", { name: "Choose several messages" }).click();
  await expect(bar(page)).toBeVisible();
};
export const headings = (text: string) => [...text.matchAll(/^(Question \d+\?|Answer \*\*\d+\*\*\.)$/gm)].map((m) => (m[1]!.startsWith("Q") ? "q" : "a") + /\d+/.exec(m[1]!)![0]);


/**
 * A shared chat of 100 messages: every message keeps a place on the page, but only those near the screen have content.
 * Empty places have a wrong height, content arrives late, and the page jumps to the end by itself every so often.
 */
export const jumpyChat = `<!DOCTYPE html><html lang="en"><head><title>Long shared chat | ChatGPT</title>
<style>body{margin:0;font:16px/1.6 system-ui}main{height:100vh;overflow-y:auto}ul{list-style:none;margin:0 auto;padding:60px 0;width:640px}li{margin:0 0 30px;overflow:hidden}</style></head>
<body><main><ul></ul></main><script>
  const main = document.querySelector("main"), list = document.querySelector("ul");
  const items = Array.from({ length: 100 }, (_, i) => {
    const li = document.createElement("li"), n = i + 1;
    li.id = "message-id-" + n;
    li.dataset.messageRole = i % 2 ? "assistant" : "user";
    li.style.height = "90px";
    li.innerHTML = '<div data-transcript-spacer></div>';
    list.append(li);
    return li;
  });
  const text = (n) => n % 2 ? '<div data-user-message-bubble><div data-user-message-copy>Question ' + n + '?</div></div>' : '<div data-assistant-markdown-root><p>Answer <strong>' + n + '</strong>.</p></div>';
  const watch = new IntersectionObserver((entries) => entries.forEach((e) => {
    const n = items.indexOf(e.target) + 1;
    clearTimeout(e.target.timer);
    e.target.timer = setTimeout(() => {
      e.target.innerHTML = e.isIntersecting ? text(n) : "<div data-transcript-spacer></div>";
      if (e.isIntersecting) e.target.style.height = 60 + (n * 211) % 700 + "px";
    }, e.isIntersecting ? 60 : 0);
  }), { root: main, rootMargin: "200px" });
  items.forEach((li) => watch.observe(li));
  main.scrollTop = 1e9;
  window.jumps = 0;
  let scrolls = 0;
  main.addEventListener("scroll", () => { if (++scrolls % 17 === 0) setTimeout(() => { window.jumps++; main.scrollTop = 1e9; }, 30); });
</script></body></html>`;
