import { signedInChat } from "../tests/browser/support/chrome";

/** An invented chat for the store images. The sums are right: 80 m² of roof x 25 mm of rain = 2 m³. */
const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="560" viewBox="0 0 1200 560">
<rect width="1200" height="560" fill="#e4f1f5"/><path d="M0 300H470C560 300 590 390 700 390H860C960 390 990 300 1080 300H1200V560H0Z" fill="#a98660"/>
<path d="M0 300H470C560 300 590 390 700 390H860C960 390 990 300 1080 300H1200V330H1090C1000 330 970 424 860 424H700C580 424 550 330 460 330H0Z" fill="#5d4a35"/>
<path d="M557 350C590 378 630 390 700 390H860C930 390 965 374 996 350Z" fill="#6db4cf" opacity=".85"/>
<path d="M60 300V150H290V300Z" fill="#f7f4ec"/><path d="M36 156L175 62L314 156Z" fill="#3c5a66"/><path d="M110 300V210H165V300Z" fill="#3c5a66"/><path d="M205 200H255V245H205Z" fill="#9fcbd9"/>
<path d="M300 158V286H470" fill="none" stroke="#7b8b92" stroke-width="10" stroke-linejoin="round"/>
<g stroke="#5aa3bf" stroke-width="4" stroke-linecap="round"><path d="M420 60l-10 34M520 110l-10 34M640 50l-10 34M760 120l-10 34M880 60l-10 34M1000 110l-10 34M1110 50l-10 34"/></g>
<g fill="none" stroke="#3f7a4c" stroke-width="7" stroke-linecap="round"><path d="M640 392C640 320 622 290 612 262M640 392C642 310 646 280 652 244M640 392C644 330 666 300 682 276"/><path d="M780 392C780 320 760 280 752 250M780 392C782 300 786 270 790 232M780 392C786 320 806 290 822 262"/><path d="M905 384C905 320 894 296 886 270M905 384C908 310 914 290 924 262"/><path d="M1035 312V236M1035 280L1016 258M1035 270L1056 246M520 318V250M520 292L502 270M520 284L540 262"/></g>
<g fill="#7a5fa8"><circle cx="652" cy="238" r="12"/><circle cx="790" cy="226" r="12"/><circle cx="752" cy="246" r="9"/></g><g fill="#d79a2b"><circle cx="1035" cy="230" r="13"/><circle cx="1058" cy="242" r="9"/><circle cx="520" cy="244" r="13"/><circle cx="500" cy="266" r="9"/></g></svg>`;

export const math = (tex: string, body: string) => `<span class="katex"><math display="block"><semantics><mrow>${body}</mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math></span>`;
export const table = (head: string[], ...rows: string[][]) => `<table><tbody><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
export const code = (language: string, label: string, text: string) => `<div data-markdown-copy="code-block"><div data-markdown-copy="exclude" class="label"><span>${label}</span></div><div role="textbox" data-language="${language}">${text.split("\n").map((l) => `<div>${l || "<br>"}</div>`).join("")}</div></div>`;

export type Turns = [question: string, answer: string][];
const TURNS: Turns = [
  ["Plan a rain garden for my small yard", `<p>Put it where water already runs after a storm, at least <strong>three metres from the house</strong>, and dig it wide and shallow.</p>
<p><button class="drawing"><img alt="A rain garden beside a house" data-drawing></button></p>
<h2>What to plant where</h2>${table(["Plant", "Best place", "Flowers"], ["Blue flag iris", "Deepest part, wet feet", "Early summer"], ["Purple coneflower", "Sloping sides", "Midsummer"], ["Yarrow", "Dry outer edge", "All summer"])}
<ul><li>Plant in spring, so roots settle before the first dry month.</li><li>Cover bare soil with five centimetres of mulch.</li></ul>`],
  ["How big does it need to be for an 80 m² roof?", `<p>Plan for a storm that brings 25 mm of rain. The roof then sheds:</p>${math("V = 80 \\times 0.025 = 2\\ \\text{m}^3", "<mi>V</mi><mo>=</mo><mn>80</mn><mo>×</mo><mn>0.025</mn><mo>=</mo><mn>2</mn><mspace width='.3em'/><msup><mtext>m</mtext><mn>3</mn></msup>")}
<p>With water standing 15 cm deep, the bed needs about <strong>13 square metres</strong>. This short program tries other storms:</p>${code("python", "Python", "roof = 80      # square metres\ndepth = 0.15   # metres of standing water\n\nfor rain in (10, 25, 40):\n    volume = roof * rain / 1000\n    print(rain, \"mm:\", round(volume / depth, 1), \"m2\")")}
<p>It prints 5.3, 13.3 and 21.3 square metres.</p>`],
  ["What should I do with it in winter?", "<p>Very little. Leave the stems standing until early spring, because insects shelter in them.</p><ul><li>Keep the inlet free of leaves.</li><li>Do not pile up snow that holds road salt.</li></ul>"],
  ["Give me a shopping list", `<p>For a bed of 13 square metres:</p>${table(["Item", "Amount"], ["Blue flag iris", "12 plants"], ["Purple coneflower", "18 plants"], ["Yarrow", "15 plants"], ["Mulch", "0.65 m³"])}`],
];

const STYLE = `<style>
.app{grid-template-columns:200px 1fr}nav{background:#f4f6f6;border-right:1px solid #e6eaeb}nav p:first-child{margin-bottom:26px}[data-app-shell-titlebar]{border-bottom:1px solid #eef1f1}
[data-virtualized-turn]{margin:0 0 30px}.acts,[role=separator]{display:none!important}.user{margin:8px 0 18px}[data-markdown-text-style] p{margin:0 0 12px}[data-markdown-text-style] h2{font-size:19px;margin:18px 0 6px}
.drawing{padding:0;border:0;background:none;display:block}.drawing img{display:block;width:600px;height:280px;border-radius:12px}math{font-size:19px;margin:6px 0 14px}[data-markdown-copy=code-block]{background:#f7f9f9;border-color:#e3e8e9}.label{color:#6b7880;font-size:13px;margin-bottom:6px}
</style>`;

/** The invented chat with other words in it. `drawing` is an SVG picture for every `data-drawing`. */
export const chatOf = (title: string, turns: Turns, drawing: string) => signedInChat.replaceAll("Rain garden plan", title).replace("</head>", `${STYLE}</head>`).replace("<script>", () => `<script>
  const list = document.querySelector("[data-chatgpt-conversation-selection-target] .flex.flex-col");
  const pattern = [...list.querySelectorAll(":scope > [data-virtualized-turn]")][1].cloneNode(true);
  list.replaceChildren(...${JSON.stringify(turns).replaceAll("</", "<\\/")}.map(([question, answer], i) => {
    const el = pattern.cloneNode(true);
    el.innerHTML = el.innerHTML.replaceAll("t2", "turn" + (i + 1));
    el.querySelector(".whitespace-pre-wrap").textContent = question;
    el.querySelector("[data-markdown-text-style]").innerHTML = answer;
    return el;
  }));
  const drawing = URL.createObjectURL(new Blob([${JSON.stringify(drawing).replaceAll("</", "<\\/")}], { type: "image/svg+xml" }));
  document.querySelectorAll("[data-drawing]").forEach((img) => { img.src = drawing; });
</script><script>`);
export const demoChat = chatOf("Rain garden plan", TURNS, DRAWING);
