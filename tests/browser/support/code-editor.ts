import { resolve } from "node:path";
import { build } from "vite";

/** The real CodeMirror, the editor whose marks ChatGPT's code blocks carry. It draws only the lines near the screen. */
let script: Promise<string> | undefined;
export const editorScript = () => (script ??= build({
  configFile: false, logLevel: "silent",
  build: { write: false, minify: true, lib: { entry: resolve("tests/fixtures/editor.js"), formats: ["iife"], name: "editor" } },
}).then((out) => {
  const [result] = [out].flat() as { output: { code: string }[] }[];
  return result!.output[0]!.code.replaceAll("</script", "<\\/script");
}));

/** Long, and as repetitive as real code: most lines appear many times. */
export const CODE = Array.from({ length: 150 }, (_, i) => [
  `function part${i % 5 === 0 ? i : ""}(list) {`, "  for (const item of list) {", "    if (!item) {", "      continue;", "    }", "", `    total += ${i % 7};`, "  }", "}", "",
]).flat().concat(Array.from({ length: 120 }, () => "  0, 0, 0,"), "// the end").join("\n");

/** Puts the code in place of the one in turn t2 of the invented chat. */
export async function withCode(html: string, code = CODE, options: { wrap?: boolean; height?: string } = {}, more = ""): Promise<string> {
  const scripts = `<script>${await editorScript()}</script><script>
    document.querySelectorAll('[data-turn-key="t2"] [data-markdown-copy="code-block"]').forEach((block) => {
      block.replaceChildren(block.querySelector('[data-markdown-copy="exclude"]'));
      showCode(block, ${JSON.stringify(code).replaceAll("</", "<\\/")}, ${JSON.stringify(options)});
    });
    ${more}
  </script></body>`;
  return html.replace("</body>", () => scripts);
}
