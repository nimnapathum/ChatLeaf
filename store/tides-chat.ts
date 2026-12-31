import { chatOf, code, math, table, type Turns } from "./demo-chat";

/** An invented chat for the README. The curve is the real sum of the Moon's and the Sun's tide over one month. */
const [MOON, SUN, MONTH] = [12.4206, 12, 29.53]; // hours, hours, days
const [LEFT, WIDTH, MIDDLE, TALL] = [60, 1080, 352, 104];
const x = (day: number) => LEFT + (day / MONTH) * WIDTH;
const wave = (day: number) => Math.cos((2 * Math.PI * day * 24) / MOON) + 0.35 * Math.cos((2 * Math.PI * day * 24) / SUN);
const reach = (day: number) => Math.hypot(1 + 0.35 * Math.cos(2 * Math.PI * day * 24 * (1 / SUN - 1 / MOON)), 0.35 * Math.sin(2 * Math.PI * day * 24 * (1 / SUN - 1 / MOON)));
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => (i / n) * MONTH);
const line = (days: number[], y: (day: number) => number) => days.map((d) => `${x(d).toFixed(1)} ${(MIDDLE - y(d) * TALL).toFixed(1)}`).join("L");

/** The Moon as the north of the Earth sees it, from new (0) to full (.5) and back. */
function moon(at: number, phase: number) {
  const r = 25, bend = r * Math.cos(2 * Math.PI * phase), right = phase < 0.5;
  const lit = phase % 1 === 0 ? "" : `<path d="M0 ${-r}A${r} ${r} 0 0 ${right ? 1 : 0} 0 ${r}A${Math.abs(bend).toFixed(2)} ${r} 0 0 ${(bend > 0) === right ? 0 : 1} 0 ${-r}Z" fill="#f4e9cd"/>`;
  return `<g transform="translate(${x(at).toFixed(1)} 96)"><circle r="${r}" fill="#1d4558"/>${lit}<circle r="${r}" fill="none" stroke="#5f8b9c" stroke-width="1.5"/></g>`;
}
const PHASES = ["New moon", "First quarter", "Full moon", "Last quarter", "New moon"];
const label = (at: number, y: number, words: string, more = "") => `<text x="${x(at).toFixed(1)}" y="${y}" text-anchor="middle" ${more}>${words}</text>`;
const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="560" viewBox="0 0 1200 560" font-family="Avenir Next, Segoe UI, sans-serif" font-size="21" fill="#c5dbe3">
<rect width="1200" height="560" fill="#0c2f3f"/>
${PHASES.map((name, i) => { const day = (i * MONTH) / 4; return `<path d="M${x(day).toFixed(1)} 176V484" stroke="#2b5668" stroke-width="1.5"/>${moon(day, (i % 4) / 4)}${label(day, 156, name)}`; }).join("")}
<path d="M${line(steps(240), reach)}L${line(steps(240).reverse(), (d) => -reach(d))}Z" fill="#2795b8" opacity=".28"/>
<path d="M${line(steps(2400), wave)}" fill="none" stroke="#8fd3e8" stroke-width="2.6" stroke-linejoin="round"/>
<g font-weight="600" fill="#fff" font-size="23">${label(MONTH / 4, 524, "Neap tides")}${label(MONTH / 2, 524, "Spring tides")}${label((MONTH * 3) / 4, 524, "Neap tides")}</g></svg>`;

const frac = (n: string) => `<mfrac><mn>1</mn><mn>${n}</mn></mfrac>`;
const TURNS: Turns = [
  ["Why are some tides much higher than others?", `<p>The Moon and the Sun each raise a tide of their own. When the two arrive together, they add up to a <strong>spring tide</strong>. About a week later they work against each other, and the sea hardly moves: a <strong>neap tide</strong>.</p>
<p><button class="drawing"><img alt="Height of the sea over one month, with the phases of the Moon" data-drawing></button></p>
<h2>The four waves behind most tides</h2>${table(["Wave", "Raised by", "One round takes"], ["M2", "The Moon", "12.42 hours"], ["S2", "The Sun", "12.00 hours"], ["K1", "The Moon and the Sun", "23.93 hours"], ["O1", "The Moon", "25.82 hours"])}
<p>M2 and S2 are almost equally long. That small difference makes the pattern above.</p>`],
  ["Can you show the sum?", `<p>The two waves fall into step again after:</p>${math("T = \\left(\\frac{1}{12.00} - \\frac{1}{12.42}\\right)^{-1} \\approx 355\\ \\text{hours}", `<mi>T</mi><mo>=</mo><msup><mrow><mo>(</mo>${frac("12.00")}<mo>−</mo>${frac("12.42")}<mo>)</mo></mrow><mn>−1</mn></msup><mo>≈</mo><mn>355</mn><mspace width='.3em'/><mtext>hours</mtext>`)}
<p>That is <strong>14.8 days</strong>, half a month from one spring tide to the next. The curve comes from this:</p>${code("python", "Python", "from math import cos, pi\n\ndef height(hours):\n    moon = 1.00 * cos(2 * pi * hours / 12.42)\n    sun = 0.35 * cos(2 * pi * hours / 12.00)\n    return moon + sun  # 1.35 at most, 0.65 a week later")}`],
  ["When should I go looking for rock pools?", "<p>Go one or two days after a new or full moon, because the sea then falls furthest.</p><ul><li>Look up low water in the local tide table.</li><li>Be there an hour before it, and follow the water down.</li><li>Turn back when the tide does.</li></ul>"],
  ["What do I take with me?", `<p>Little, and nothing that minds salt water:</p>${table(["Take", "For"], ["Shoes that grip", "Wet rock and weed"], ["A clear tub", "A closer look, then back it goes"], ["The tide table", "Knowing when to leave"])}`],
];

export const TITLE = "Reading the tides";
export const tidesChat = chatOf(TITLE, TURNS, DRAWING);
