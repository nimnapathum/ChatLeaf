/** Checks the zip and the images against the rules of the Chrome Web Store. Run: npm run zip && npm run store:check */
import { existsSync, readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const zipName = `dist/${pkg.name}-${pkg.version}-chrome.zip`;
const problems = [], todo = [];
const check = (ok, text) => { if (!ok) problems.push(text); };

if (!existsSync(zipName)) {
  console.error(`${zipName} is not there. Run: npm run zip`);
  process.exit(1);
}
const zip = readFileSync(zipName);
const files = unzipSync(zip);
const names = Object.keys(files).filter((n) => !n.endsWith("/"));
const read = (name) => strFromU8(files[name]);
const manifest = JSON.parse(read("manifest.json"));

check(manifest.manifest_version === 3, "The manifest is not version 3.");
check(manifest.version === pkg.version, `The package has version ${manifest.version}, but package.json has ${pkg.version}.`);
check(manifest.description.length <= 132, `The description has ${manifest.description.length} characters. 132 is the limit.`);
check(!/gpt|openai/i.test(manifest.name), "The name uses another company's trademark.");
for (const key of ["permissions", "optional_permissions", "host_permissions", "optional_host_permissions"]) check(!manifest[key]?.length, `The manifest asks for ${key}: ${manifest[key]}. Explain it in store/privacy-answers.md, or remove it.`);
check(JSON.stringify(manifest.content_scripts.flatMap((c) => c.matches)) === '["https://chatgpt.com/*"]', "ChatLeaf runs on other websites than the store text says. Make the package with: npm run zip");
check(readFileSync("store/listing.md", "utf8").includes(`| ${manifest.description} |`), "The summary in store/listing.md differs from the package.");

const own = /^(manifest\.json|background\.js|popup\.html|preview\.html|THIRD-PARTY-LICENSES\.txt|(chunks|content-scripts)\/[\w-]+\.js|assets\/[\w-]+\.(css|woff2)|icon\/\d+\.png)$/;
for (const name of names) check(own.test(name), `Unexpected file in the package: ${name}`);
for (const name of names.filter((n) => n.endsWith(".js"))) {
  check(!/\beval\(|new Function\(|importScripts\(|import\(\s*["'`]https?:/.test(read(name)), `${name} could run code from outside the package.`);
}
for (const name of names.filter((n) => n.endsWith(".html"))) check(!/(src|href)="https?:/.test(read(name)), `${name} loads something from the internet.`);

const size = (png) => `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
const images = { "public/icon/128.png": "128x128", "store/images/tile-440x280.png": "440x280" };
for (const name of ["1-save", "2-preview", "3-choose", "4-report", "5-markdown"]) images[`store/images/${name}.png`] = "1280x800";
for (const [name, wanted] of Object.entries(images)) check(existsSync(name) && size(readFileSync(name)) === wanted, `${name} is missing or not ${wanted}.`);
check(Buffer.from(files["icon/128.png"]).equals(readFileSync("public/icon/128.png")), "The package has an older icon. Build it again.");

for (const file of ["store/listing.md", "store/privacy-answers.md"]) {
  for (const [, words] of readFileSync(file, "utf8").matchAll(/\| \[([^\]]+)\] \||^\[([^\]]+)\]$/gm)) if (words) todo.push(`${file}: ${words}`);
}
if (/^\[public address/m.test(readFileSync("store/privacy-answers.md", "utf8"))) todo.push("store/privacy-answers.md: public address of PRIVACY.md");

console.log(`${zipName}: version ${manifest.version}, ${names.length} files, ${(zip.length / 1024).toFixed(0)} KB`);
if (todo.length) console.log(`\nStill to fill in:\n${todo.map((t) => `  - ${t}`).join("\n")}`);
if (problems.length) {
  console.error(`\nThe store may refuse this:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log("\nThe package and the images follow the store's rules that can be checked here.");
