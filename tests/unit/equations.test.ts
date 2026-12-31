// @vitest-environment jsdom
import katex from "katex";
import { expect, test } from "vitest";
import { equationOf } from "../../src/page/equations";

const read = (html: string) => {
  document.body.innerHTML = html;
  return equationOf(document.body.firstElementChild!);
};
const math = (inside: string, more = "") => `<math ${more}>${inside}</math>`;

test("uses the source that the page keeps", () => {
  expect(read(math('<semantics><mi>x</mi><annotation encoding="application/x-tex">x^2</annotation></semantics>', 'display="block"'))).toEqual({ tex: "x^2", display: true });
  expect(read(math("<mi>x</mi>", 'alttext="\\frac{a}{b}"'))).toEqual({ tex: "\\frac{a}{b}", display: false });
  expect(read(`<mjx-container display="true"><svg><g data-mw='{"attrs":{},"body":{"extsrc":"ax^2+c"}}'></g></svg></mjx-container>`)).toEqual({ tex: "ax^2+c", display: true });
  expect(read('<script type="math/tex; mode=display">E=mc^2</script>')).toEqual({ tex: "E=mc^2", display: true });
  expect(read("<p>no equation</p>")).toBeUndefined();
});

test.each([
  ["<msup><mi>x</mi><mn>2</mn></msup><mo>−</mo><mn>1</mn>", "{x}^{2}-1"],
  ["<mfrac><mrow><mo>−</mo><mi>b</mi><mo>±</mo><msqrt><msup><mi>b</mi><mn>2</mn></msup><mo>−</mo><mn>4</mn><mi>a</mi><mi>c</mi></msqrt></mrow><mrow><mn>2</mn><mi>a</mi></mrow></mfrac>", "\\frac{-b\\pm \\sqrt{{b}^{2}-4ac}}{2a}"],
  ["<munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>0</mn></mrow><mi>n</mi></munderover><msub><mi>α</mi><mi>i</mi></msub>", "\\sum _{i=0}^{n}{\\alpha}_{i}"],
  ["<mi>sin</mi><mo>\u2061</mo><mi>θ</mi><mo>≤</mo><mover><mi>x</mi><mo>¯</mo></mover>", "\\sin \\theta \\le \\overline{x}"],
  ["<mo>(</mo><mtable><mtr><mtd><mn>1</mn></mtd><mtd><mn>0</mn></mtd></mtr><mtr><mtd><mn>0</mn></mtd><mtd><mn>1</mn></mtd></mtr></mtable><mo>)</mo>", "(\\begin{matrix}1 & 0 \\\\ 0 & 1\\end{matrix})"],
  ["<mroot><mi>𝑥</mi><mn>3</mn></mroot><mtext>50% of</mtext><mi>Γ</mi><mo>{</mo>", "\\sqrt[3]{x}\\text{50\\% of}\\Gamma \\{"],
])("writes LaTeX for what is shown: %#", (shown, tex) => {
  expect(read(math(shown))!.tex).toBe(tex);
  expect(() => katex.renderToString(tex, { throwOnError: true, strict: "ignore" })).not.toThrow();
});
