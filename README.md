# ChatLeaf

![ChatLeaf turns AI chats into documents: the Save card, and the finished pages of a PDF with a chart, a table and an equation](docs/images/hero.png)

A browser extension that saves a ChatGPT, Claude or Gemini answer as a styled PDF or clean Markdown, with its pictures, equations, tables and code. It also saves the article on any other web page, or a part of it that you pick. Everything happens on your own computer.

ChatLeaf works with ChatGPT, Claude and Gemini. It is not made by, endorsed by or connected to OpenAI, Anthropic or Google.

**Status:** early. It saves one answer, the messages you tick, or the whole open chat, as one document, in two PDF styles. It is not in the browser stores yet; see [what changed](CHANGELOG.md), [the plan](docs/scope-and-architecture.md) and the [clickable mockup](docs/mockup/index.html).

## Try it

You need Node 22 or newer, and Chrome, Edge or Firefox 140 or newer, on Windows, Mac or Linux.

```bash
npm install
```

```bash
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Press **Load unpacked** and choose the `dist/chrome-mv3` folder.
3. Open a ChatGPT, Claude or Gemini chat, reload the page once, and point at an answer. Press **Save** beside it.

![An answer in a chat with the Save button beside it, and the card that opens: Preview PDF, Save Markdown, copy, and Add to binder](docs/images/save.png)

**In Firefox:** run `npm run build:firefox`, open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and choose `dist/firefox-mv2/manifest.json`. Firefox removes it when you close the browser, so load it again next time.

The card shows what will be saved. Switch **Include my question** off to save the answer alone. `Alt+Shift+S` (`Option+Shift+S` on a Mac) opens the same card for the answer on screen, and the ChatLeaf button in the toolbar lists every answer the page has loaded.

**Several messages:** press **Choose several messages** in that card or in the toolbar window, then tick what you want. Ticks stay while you scroll. Shift-click ticks everything in between. The bar at the bottom saves them as one document, in the order of the chat.

**The whole chat:** press **Select all** in that bar. ChatLeaf scrolls through the open chat, ticks every message, and brings you back to where you were. Keep the tab visible while it works; it waits when you switch to another tab. **Stop** or Esc ends it and keeps what was collected. It works only on the chat you have open, and only when you press it.

**Any other page:** open an article, press ChatLeaf in the browser's toolbar, then **Save this page**. ChatLeaf finds the main part and leaves out menus, side columns and comments. If it chose wrongly, press **+** or **−** in the card for a larger or smaller part, or **Choose another part** and click it. The arrow keys work there too: Up is larger, Down is smaller, Left and Right go to the next part, Enter takes it.

**One PDF from many places:** press **Add to binder** in the card, or in the `...` menu when you choose several messages. Do the same in other chats and on other pages. Then press **Open binder** in the message, or in the toolbar window.

![The binder: a list of three parts from ChatGPT, Claude and a website, beside the PDF they become, with a contents page](docs/images/binder.png)

- Drag the parts into order, or use the arrows. The cross takes a part out, and **Undo** brings it back while the tab is open.
- The PDF gets a title, a contents page with page numbers, a line under each part that says where it comes from, and a list of sources at the end. Each can be turned off.
- **Edit the text** works here too. Click a part's title to give it a better name.
- The binder stays in your browser when you close it, with your order and changes. **Empty the binder** starts a new one. There is one binder at a time, it makes PDFs only, and it is off in private windows.

**With the keyboard:** `Alt+Shift+S` (`Option+Shift+S` on a Mac) opens the card. While you choose messages, Up and Down go from message to message, Space ticks, Shift+Space ticks everything in between, and Page Up, Page Down, Home and End scroll the chat. Esc goes back one step, and then returns you to where you were typing.

**No Save button?** Press ChatLeaf in the browser's toolbar (the puzzle piece lists it). It says what is wrong. **Something wrong?** there leads to **Copy page details**, which copies the page's structure, without any chat text, for a bug report.

## What you get

**Preview PDF** opens a tab with the exact pages that will be printed. Change the title, style, page size, date and link there, then press **Save as PDF**. In Firefox's print window the choice is called **Save to PDF**.

![The same answer in both styles: Chat on the left, Report on the right](docs/images/styles.png)

- **Chat** looks like the conversation, with your questions in bubbles.
- **Report** reads like a written document: a book typeface, wide margins, and short questions as headings. A longer question becomes a marked passage. With three or more questions it starts with a contents page: every question with its page number, and a link to it. You can turn that off.

The text in the file can be selected and searched. Long code and tables continue on the next page, and wide ones are made to fit.

**Edit the text** in the preview changes the document before you save it:

- Click any text to change it. Enter starts a new paragraph, list item or line in a table cell.
- The two buttons beside the piece add text below it, or remove it. In a table they add and remove rows.
- **Add text at the top** is for a note of your own, and **Remove the whole table** (or list, quote or question) takes out more at once.
- **Undo** and **Redo** go through every step.

Equations and pictures can be removed, not changed. Only the PDF changes: the chat, Markdown and copies stay as they are. The changes live in that tab, so save the PDF before you close it; the browser asks if you forget. Only the binder keeps its changes.

**Your own look** in the preview changes the font, text size, margins and the colour of headings and links, and puts your name and logo above the title. It is remembered in this browser. A light colour is made darker, so the words stay easy to read. Your name and logo go into the PDF only.

**Copy with formatting**, the last button in the card, is for Word, Google Docs and email: headings, tables, code and pictures come along. A plain text editor gets Markdown from the same copy. Equations are copied as LaTeX. When you choose several messages, the `...` menu has it too, beside **Copy as Markdown**.

**Save Markdown** gives you:

- Your question and the answer, in one `.md` file.
- A `.zip` with an `images` folder when there are pictures.
- Equations as `$...$` and `$$...$$`, tables, code with its language, and links.

## Where it works

| | |
| --- | --- |
| Tested | Chrome on a Mac. Firefox and Chromium on Linux |
| Should work, not tested yet | Chrome, Edge and Firefox on Windows. Edge is built on the same engine as Chrome |
| Not yet | Safari, phones and tablets |

| Website | |
| --- | --- |
| ChatGPT | Supported |
| Gemini | New. Tried on a real chat, and tested on an invented one |
| Any other page | New. Tried on real articles and documentation from Wikipedia, MDN, GitHub, web.dev, python.org, a blog and an internet standard, and tested on an invented one. Results differ between websites |
| Claude | New. Text, code, tables, equations, charts and pictures from a web search are built from a real page's structure, and tested on an invented chat |

The store package leaves Claude, Gemini and other pages out for now, so it asks for chatgpt.com only and for no permissions.

For other pages, ChatLeaf uses two permissions, `activeTab` and `scripting`. They let it onto a page only after you press its toolbar button there, and the browser shows no warning for them.

## Known limits

- Signed-in chats are supported from a description of the page's structure, and tested on an invented chat built the same way. Please report anything that looks wrong.
- ChatGPT may load only the visible part of a long code block. ChatLeaf scrolls through it when you save, puts the lines together, and comes back. If some lines never load, it says so and marks the place in the file.
- Newer answers show some sources as small labels whose full address appears only on hover. Those become links to the website, not to the exact page.
- Pictures from other websites usually cannot be copied. The file links to them online instead.
- Pictures in Gemini may need your Google sign-in. ChatLeaf asks for pictures without it, so some may be linked instead of copied, and such links can stop working.
- In Claude, its thinking, artifacts and interactive parts are not copied. The file names each one it left out. Pictures you uploaded to Claude have not been tried yet.
- Sources that Gemini lists apart from its answer are not saved yet.
- ChatGPT loads only part of a long chat at a time. If you jump past messages inside a Shift-click range, the bar asks you to scroll past them so they can be added.
- On other pages, ChatLeaf saves what is on the page now. Text that loads as you scroll has to be loaded first. Videos and parts from other websites are named in the file, with a link when there is one. Browsers do not let extensions onto their own pages, their stores or PDF files.
- A start page with many short items, such as a news front page, has no main part. Pick the part you want there.
- Copying with formatting is tested for what reaches the clipboard, not yet inside Word or Google Docs themselves.
- The binder is one document at a time, and is lost when you remove ChatLeaf or clear its data. Pictures that could only be linked are linked in the binder too, and can stop working later.
- Refreshing a PDF preview works only while its page stays open.
- When a website changes its page, ChatLeaf can stop working until its adapter is updated.

## Working on it

| Command | What it does |
| --- | --- |
| `npm run dev` | Opens a browser with the extension, and reloads it as you edit |
| `npm run check` | Checks the types |
| `npm test` | Runs the unit tests |
| `npm run build && npm run test:browser` | Runs the built extension in your installed Chrome, on an invented chat |
| `npm run build:firefox && npm run test:firefox` | Runs it in real Firefox. Needs `openssl` and `pdfinfo`; set `FIREFOX` to the program if it is not in the usual Mac place |
| `docker build -f tests/linux/Dockerfile -t chatleaf-test .` | Makes the Linux test setup once, about 2 GB |
| `npm run test:linux` | Runs both builds in Firefox and Chromium on Linux, without a network |
| `npm run release` | Makes `dist/ChatLeaf-<version>.zip` for GitHub, with all websites, and the notes for the release |
| `npm run zip && npm run store:check` | Makes the store package and checks it. Run `npm run build` again afterwards |
| `npm run store:images` | Makes the store images from the built extension |
| `npm run readme:images` | Makes the images on this page from the built extension |

See [CONTRIBUTING.md](CONTRIBUTING.md) for how the code is arranged, [PRIVACY.md](PRIVACY.md) for how your data is handled, and [the release checklist](store/release-checklist.md). Licence: [MIT](LICENSE).
