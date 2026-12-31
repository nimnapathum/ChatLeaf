/** What a style sheet can change in a drawing. */
const LOOK = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "display", "visibility", "font-family", "font-size", "font-weight", "font-style", "letter-spacing", "text-anchor", "dominant-baseline", "paint-order"];

/**
 * Turns a drawing on the page into a picture of its own. The page colours it with style sheets, which do not come along,
 * so every part gets its colours written on it. The background comes along too: light words need a dark one.
 */
export function drawing(svg: SVGSVGElement): string {
  const { width, height } = svg.getBoundingClientRect();
  if (!width || !height) return "";
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const parts = [svg, ...svg.querySelectorAll<SVGElement>("*")];
  [copy, ...copy.querySelectorAll<SVGElement>("*")].forEach((el, i) => {
    const style = getComputedStyle(parts[i]!);
    el.removeAttribute("class");
    el.setAttribute("style", LOOK.map((name) => `${name}:${style.getPropertyValue(name).replace(/"/g, "'")}`).join(";"));
    if (style.transform !== "none" && !el.hasAttribute("transform")) el.style.transform = style.transform;
  });
  if (!copy.hasAttribute("viewBox")) copy.setAttribute("viewBox", `0 0 ${width} ${height}`);
  copy.setAttribute("width", String(Math.round(width)));
  copy.setAttribute("height", String(Math.round(height)));
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const { x, y, width: w, height: h } = copy.viewBox.baseVal ?? { x: 0, y: 0, width, height };
  const back = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [name, value] of Object.entries({ x, y, width: w, height: h, fill: background(svg) })) back.setAttribute(name, String(value));
  copy.prepend(back);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
}

function background(el: Element): string {
  for (let at: Element | null = el; at; at = at.parentElement) {
    const color = getComputedStyle(at).backgroundColor;
    if (color && !/transparent|,\s*0\)$|\/\s*0\)$/.test(color)) return color;
  }
  return "#fff";
}
