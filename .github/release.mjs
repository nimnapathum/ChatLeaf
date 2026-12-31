/** Packs the built extension for people who install it from GitHub, and writes the notes for its release. Run: npm run release */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";

const stop = (text) => {
  console.error(text);
  process.exit(1);
};
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const tag = process.env.TAG;
if (tag && tag !== `v${version}`) stop(`The tag is ${tag}, but package.json has version ${version}. Give both the same number.`);

const built = "dist/chrome-mv3";
const manifest = JSON.parse(readFileSync(`${built}/manifest.json`, "utf8"));
if (manifest.version !== version) stop(`${built} has version ${manifest.version}, but package.json has ${version}. Build it again.`);
// The store package leaves out some websites. This one must not.
for (const site of ["chatgpt.com", "claude.ai", "gemini.google.com"]) {
  if (!manifest.content_scripts.some((c) => c.matches.includes(`https://${site}/*`))) stop(`${built} does not run on ${site}. Build it with: npm run build`);
}

const changes = readFileSync("CHANGELOG.md", "utf8").split(/^## /m).find((part) => part.startsWith(`${version},`));
if (!changes) stop(`CHANGELOG.md has nothing about ${version}. Add it first.`);

// Everything is in one folder, so that unzipping makes one folder too.
const name = `ChatLeaf-${version}`;
const files = readdirSync(built, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== ".DS_Store").map((f) => join(f.parentPath, f.name)).sort();
const zip = zipSync(Object.fromEntries(files.map((f) => [`${name}/${f.slice(built.length + 1).replaceAll("\\", "/")}`, readFileSync(f)])), { level: 9 });
writeFileSync(`dist/${name}.zip`, zip);

writeFileSync("dist/release-notes.md", `Saves ChatGPT, Claude and Gemini answers, or a part of any web page, as a styled PDF or clean Markdown.

## What changed

${changes.slice(changes.indexOf("\n")).trim()}

## Install in Chrome or Edge

1. Download \`${name}.zip\` below and unzip it. Keep the folder: the browser runs ChatLeaf from it.
2. Open \`chrome://extensions\` (in Edge, \`edge://extensions\`) and turn on **Developer mode**.
3. Press **Load unpacked** and choose the \`${name}\` folder.
4. Reload the chats you already have open.

**Updating:** ChatLeaf does not update by itself. Put the new files into the folder you already use, in place of the old ones, and press the reload arrow on ChatLeaf in \`chrome://extensions\`. Loading it from another folder starts with an empty binder.

ChatLeaf is an independent project. It is not made by, endorsed by or connected to OpenAI, Anthropic or Google.
`);
console.log(`dist/${name}.zip: ${files.length} files, ${Math.round(zip.length / 1024)} KB\ndist/release-notes.md`);
