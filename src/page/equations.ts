/** Equations on web pages: the LaTeX they came from when the page still has it, or else LaTeX made from what is shown. */
export type Equation = { tex: string; display: boolean };

export function equationOf(el: Element): Equation | undefined {
  const tag = el.localName;
  if (tag === "script" && /^math\/tex/.test(el.getAttribute("type") ?? "")) return { tex: el.textContent!.trim(), display: /mode=display/.test(el.getAttribute("type")!) };
  if (tag !== "math" && tag !== "mjx-container") return undefined;
  // MathJax keeps a copy for screen readers. Wikipedia writes its own source on the drawing.
  const math = tag === "math" ? el : el.querySelector("math") ?? el.querySelector("[data-mw]");
  if (!math) return undefined;
  let source = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? math.getAttribute("alttext") ?? math.getAttribute("data-latex");
  let block = false;
  try {
    const { body, attrs } = JSON.parse(math.getAttribute("data-mw") ?? "{}");
    source ??= body?.extsrc;
    block = attrs?.display === "block";
  } catch { /* Not Wikipedia's. */ }
  const tex = (source ?? (math.localName === "math" ? row(math) : "")).trim();
  return tex ? { tex, display: block || math.getAttribute("display") === "block" || el.getAttribute("display") === "true" } : undefined;
}

const SIGNS: Record<string, string> = {
  "−": "-", "±": "\\pm ", "∓": "\\mp ", "×": "\\times ", "·": "\\cdot ", "⋅": "\\cdot ", "÷": "\\div ", "≤": "\\le ", "≥": "\\ge ", "≠": "\\ne ", "≈": "\\approx ", "≡": "\\equiv ", "∼": "\\sim ", "∝": "\\propto ",
  "∞": "\\infty ", "∑": "\\sum ", "∏": "\\prod ", "∫": "\\int ", "∮": "\\oint ", "∂": "\\partial ", "∇": "\\nabla ", "√": "\\surd ", "∈": "\\in ", "∉": "\\notin ", "⊂": "\\subset ", "⊆": "\\subseteq ", "∪": "\\cup ", "∩": "\\cap ", "∅": "\\emptyset ",
  "∀": "\\forall ", "∃": "\\exists ", "¬": "\\neg ", "∧": "\\land ", "∨": "\\lor ", "→": "\\to ", "←": "\\leftarrow ", "↔": "\\leftrightarrow ", "⇒": "\\Rightarrow ", "⇔": "\\Leftrightarrow ", "↦": "\\mapsto ", "…": "\\dots ", "⋯": "\\cdots ", "⋮": "\\vdots ", "⋱": "\\ddots ",
  "′": "'", "″": "''", "‖": "\\|", "⟨": "\\langle ", "⟩": "\\rangle ", "ℝ": "\\mathbb{R}", "ℕ": "\\mathbb{N}", "ℤ": "\\mathbb{Z}", "ℚ": "\\mathbb{Q}", "ℂ": "\\mathbb{C}", "ℏ": "\\hbar ", "∘": "\\circ ", "⊥": "\\perp ", "∥": "\\parallel ", "\u2061": "", "\u2062": "", "\u2063": "", "\u00a0": "\\ ",
};
"alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho  sigma tau upsilon phi chi psi omega".split(" ").forEach((name, i) => {
  if (!name) return;
  SIGNS[String.fromCharCode(0x3b1 + i)] = name === "omicron" ? "o" : `\\${name} `;
  if (/^(gamma|delta|theta|lambda|xi|pi|sigma|upsilon|phi|psi|omega)$/.test(name)) SIGNS[String.fromCharCode(0x391 + i)] = `\\${name[0]!.toUpperCase()}${name.slice(1)} `;
});
Object.assign(SIGNS, { "ϵ": "\\epsilon ", "ε": "\\varepsilon ", "φ": "\\varphi ", "ϕ": "\\phi ", "ϑ": "\\vartheta " });
const ACCENTS: Record<string, string> = { "¯": "\\overline", "‾": "\\overline", "ˉ": "\\overline", "^": "\\hat", "ˆ": "\\hat", "~": "\\tilde", "˜": "\\tilde", "→": "\\vec", "⃗": "\\vec", "˙": "\\dot", ".": "\\dot", "¨": "\\ddot", "⏞": "\\overbrace" };
const NAMES = /^(sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|log|ln|exp|lim|max|min|sup|inf|det|dim|gcd|ker|arg|deg|Pr)$/;

const signs = (text: string) => [...text.normalize("NFC")].map((c) => SIGNS[c] ?? (/[#%&$_{}]/.test(c) ? `\\${c}` : c === "\\" ? "\\backslash " : c)).join("");
const row = (el: Element): string => [...el.children].map(part).join("");
const group = (el: Element | undefined) => `{${el ? part(el).trim() : ""}}`;

function part(el: Element): string {
  const [a, b, c] = el.children;
  const text = (el.textContent ?? "").trim();
  switch (el.localName) {
    case "mi": return NAMES.test(text) ? `\\${text} ` : [...text].length > 1 && !SIGNS[text] ? `\\mathrm{${signs(text)}}` : el.getAttribute("mathvariant") === "bold" ? `\\mathbf{${signs(text)}}` : signs(text.normalize("NFKC") === text ? text : SIGNS[text] ? text : text.normalize("NFKC"));
    case "mn": return signs(text);
    case "mo": return NAMES.test(text) ? `\\${text} ` : /^[a-z]{2,}$/i.test(text) ? `\\operatorname{${text}}` : signs(text);
    case "mtext": case "ms": return text ? `\\text{${text.replace(/[#%&$_{}\\]/g, "\\$&")}}` : "\\ ";
    case "mspace": return "\\,";
    case "msup": return `${group(a)}^${group(b)}`;
    case "msub": return `${group(a)}_${group(b)}`;
    case "msubsup": return `${group(a)}_${group(b)}^${group(c)}`;
    case "mfrac": return a && b && el.getAttribute("linethickness") === "0" ? `{${part(a)}\\atop ${part(b)}}` : `\\frac${group(a)}${group(b)}`;
    case "msqrt": return `\\sqrt{${row(el)}}`;
    case "mroot": return `\\sqrt[${b ? part(b).trim() : ""}]${group(a)}`;
    case "munder": return large(a) ? `${part(a!)}_${group(b)}` : /^[_̲‾¯]$/.test(b?.textContent?.trim() ?? "") ? `\\underline${group(a)}` : `\\underset${group(b)}${group(a)}`;
    case "mover": {
      const accent = ACCENTS[b?.textContent?.trim() ?? ""];
      return accent ? `${accent}${group(a)}` : large(a) ? `${part(a!)}^${group(b)}` : `\\overset${group(b)}${group(a)}`;
    }
    case "munderover": return large(a) ? `${part(a!)}_${group(b)}^${group(c)}` : `\\overset${group(c)}{\\underset${group(b)}${group(a)}}`;
    case "mfenced": return `\\left${signs(el.getAttribute("open") ?? "(") || "."}${[...el.children].map(part).join(",")}\\right${signs(el.getAttribute("close") ?? ")") || "."}`;
    case "mtable": return `\\begin{matrix}${[...el.children].map((r) => [...r.children].map(row).join(" & ")).join(" \\\\ ")}\\end{matrix}`;
    case "semantics": return a ? part(a) : "";
    case "annotation": case "annotation-xml": case "mphantom": return "";
    default: return el.children.length ? row(el) : signs(text);
  }
}

/** Signs that carry their limits above and below. */
const large = (el: Element | undefined) => /^([∑∏∫∮⋃⋂]|lim|max|min|sup|inf)$/.test(el?.textContent?.trim() ?? "");
