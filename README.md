# ChatLeaf

A browser extension that saves a ChatGPT answer as a styled PDF or clean Markdown, with its pictures, equations, tables and code. Everything happens on your own computer.

ChatLeaf works with ChatGPT. It is not made by, endorsed by or connected to OpenAI.

**Status:** early. It saves one answer, the messages you tick, or the whole open chat, as one document, in two PDF styles. It is not in the browser stores yet; see [the plan](docs/scope-and-architecture.md) and the [clickable mockup](docs/mockup/index.html).

## Try it

You need Node 22 or newer, and Chrome or Edge.

```bash
npm install
```

```bash
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Press **Load unpacked** and choose the `dist/chrome-mv3` folder.
3. Open a ChatGPT chat, reload the page once, and point at an answer. Press **Save** beside it.

The card shows what will be saved. Switch **Include my question** off to save the answer alone. `Alt+Shift+S` (`Option+Shift+S` on a Mac) opens the same card for the answer on screen, and the ChatLeaf button in the toolbar lists every answer the page has loaded.

**Several messages:** press **Choose several messages** in that card or in the toolbar window, then tick what you want. Ticks stay while you scroll. Shift-click ticks everything in between. The bar at the bottom saves them as one document, in the order of the chat.

**The whole chat:** press **Select all** in that bar. ChatLeaf scrolls through the open chat, ticks every message, and brings you back to where you were. Keep the tab visible while it works; it waits when you switch to another tab. **Stop** or Esc ends it and keeps what was collected. It works only on the chat you have open, and only when you press it.

**With the keyboard:** `Alt+Shift+S` (`Option+Shift+S` on a Mac) opens the card. While you choose messages, Up and Down go from message to message, Space ticks, Shift+Space ticks everything in between, and Page Up, Page Down, Home and End scroll the chat. Esc goes back one step, and then returns you to where you were typing.

**No Save button?** Press ChatLeaf in the browser's toolbar (the puzzle piece lists it). It says what is wrong. **Something wrong?** there leads to **Copy page details**, which copies the page's structure, without any chat text, for a bug report.

## What you get

**Preview PDF** opens a tab with the exact pages that will be printed. Change the title, style, page size, date and link there, then press **Save as PDF**.

- **Chat** looks like the conversation, with your questions in bubbles.
- **Report** reads like a written document: a book typeface, wide margins, and short questions as headings. A longer question becomes a marked passage. With three or more questions it starts with a contents page: every question with its page number, and a link to it. You can turn that off.

The text in the file can be selected and searched. Long code and tables continue on the next page, and wide ones are made to fit.

**Save Markdown** gives you:

- Your question and the answer, in one `.md` file.
- A `.zip` with an `images` folder when there are pictures.
- Equations as `$...$` and `$$...$$`, tables, code with its language, and links.

## Known limits

- Signed-in chats are supported from a description of the page's structure, and tested on an invented chat built the same way. Please report anything that looks wrong.
- ChatGPT may load only the visible part of a long code block. ChatLeaf scrolls through it when you save, puts the lines together, and comes back. If some lines never load, it says so and marks the place in the file.
- Newer answers show some sources as small labels whose full address appears only on hover. Those become links to the website, not to the exact page.
- Pictures from other websites usually cannot be copied. The file links to them online instead.
- ChatGPT loads only part of a long chat at a time. If you jump past messages inside a Shift-click range, the bar asks you to scroll past them so they can be added.
- Refreshing a PDF preview works only while its chat stays open.
- When ChatGPT changes its page, ChatLeaf can stop working until its adapter is updated.

## Working on it

| Command | What it does |
| --- | --- |
| `npm run zip && npm run store:check` | Makes the store package and checks it |
| `npm run store:images` | Makes the store images from the built extension |
| `npm run dev` | Opens a browser with the extension, and reloads it as you edit |
| `npm run check` | Checks the types |
| `npm test` | Runs the unit tests |
| `npm run build && npm run test:browser` | Runs the built extension in your installed Chrome, on an invented chat |

See [CONTRIBUTING.md](CONTRIBUTING.md) for how the code is arranged, [PRIVACY.md](PRIVACY.md) for how your data is handled, and [the release checklist](store/release-checklist.md). Licence: [MIT](LICENSE).
