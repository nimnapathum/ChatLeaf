# ChatLeaf: scope and architecture

Written 31 December 2026. "ChatLeaf" is a working name; nobody has checked it for conflicts yet.

**What it is:** a free, open source browser extension that turns the parts of a web page you choose into a clean document: a Markdown file or a well-styled PDF, with images. It starts with ChatGPT and is built so that other websites can be added. Everything happens on your own computer.

**Version 1 is done when** you can pick messages in a real ChatGPT chat, including code, tables, equations and images, and get a document that needs no fixing by hand. Saving one answer should take two clicks to reach the preview or the file.

## 1. Scope

### In version 1

| Area | What it does |
|---|---|
| Browsers | Chrome, Edge and Firefox on a computer: Windows, Mac and Linux |
| Site | `chatgpt.com` normal chats and shared chat pages |
| Choosing | Save one answer directly, tick several messages, or press **Select all** for the whole chat |
| What is exported | Headings, bold and italic, lists, links, quotes, tables, code with its language, equations, source links, **pictures you uploaded and pictures ChatGPT made** |
| Markdown | GitHub style. Equations as `$...$` and `$$...$$`. With pictures you get a `.zip` holding the `.md` and an `images/` folder; without, a plain `.md`. Text can also be copied |
| PDF | Preview first. Selectable text, coloured code, page numbers, no code line or table row cut in half. A4 or Letter |
| Styles | **Chat**, which keeps the look of the conversation, and **Report**, which reads like a written document and can start with a contents page |
| Usability | Section 3. Works by keyboard, and in light and dark mode |
| Honest failures | If a message or picture cannot be read, it says which one. It never saves an incomplete file silently |

### Later, in this order

1. **Any website:** pick the main article or one part of a page. **Built in 0.13.0,** still outside the store package
2. Export only the text you highlighted
3. Special support for other sites: Claude and Gemini first. **Built in 0.11.0 and 0.12.0,** still outside the store package
4. Safari, which needs a paid Apple developer account to publish
5. Word and HTML files. **Copy with formatting** and **Your own look** (font, size, margins, colour, name, logo) were **built in 0.13.0**
6. **Binder:** parts from many chats and pages in one PDF, with contents and sources. **Built in 0.15.0**

### Not planned

- Exporting your whole chat history. OpenAI already has a data export for that, and it raises the terms risk in section 7.
- Accounts, a server, cloud storage, analytics or payments
- ChatGPT's reasoning summaries, canvas and deep research reports. The extension shows "not included" where one was.

## 2. What the page looks like today

I inspected several public shared chats on 31 December 2026, signed out. These findings drive the design.

| Finding | What it means for us |
|---|---|
| The old message marker `data-message-author-role` is gone. Messages are now `li[data-message-role]` with a stable `id` | Exporter code found online may be out of date. All ChatGPT selectors must live in one file |
| **Long chats are only partly loaded.** In a 105-message chat, 6 messages had content and 99 were empty placeholders. Content appears near the screen and is removed again when you scroll away | We cannot read the whole page at export time. Copy each message when it is ticked. **Select all** must scroll through the chat |
| When a script scrolled that chat, the page sometimes jumped back to the bottom | **Select all** must check where it landed and try again |
| Pictures are `blob:` addresses that belong to the page. A script in the page could read both an uploaded picture and a generated one at full size | No extra permission or download is needed. The address stops working once the page drops it, so copy the picture together with its message |
| Pictures sit outside the answer's text block | The adapter must collect pictures from the whole message, not only from its text |
| Equations keep their original LaTeX in an `annotation` tag, marked `inline` or `display` | Equations can be exported exactly |
| **Answers come in two kinds of markup.** Older ones use ordinary tags. Newer ones use parts marked `data-d-component`, where bold and italic are only styles and table headers have no section of their own | The adapter handles both. It must read the live page, because bold text can only be seen in the computed style |
| Newer answers show some sources as a small label. The full address appears only on hover | The label becomes a link to the website, not to the exact page |
| ChatGPT's drawings are SVG pictures inside the page. Pictures from other websites usually cannot be read | Drawings are saved after removing any scripts. Pictures from other websites are linked, not copied |
| Code blocks carry `data-code-language` | Code keeps its language label |
| Class names are generated (`x1rg5ohu`) | Never select by class name, and do not copy the page's own CSS. Our styles recreate the look |

### The signed-in app is different

A structure report from one signed-in chat (31 December 2026) showed a separate app with its own markup. Code blocks and pictures below come from what other open source projects have written down about it.

| Finding | What it means for us |
|---|---|
| Each `data-turn-key` holds one question and its answer. There is no `data-message-role` | The adapter has its own section for this app |
| The thread can be in the page twice, once unseen | Each turn counts once, and the visible copy wins |
| Code sits in a text editor, one element per line, with no `pre` tag. Inline code is marked `data-markdown-copy="inline-code"` | Both are read by their marks. The editor draws only the lines near the screen, so ChatLeaf scrolls through long code and joins the pieces. Lines that never load are reported and marked in the file |
| Pictures sit inside buttons, sometimes with a blurred copy behind | Buttons are searched for pictures, and only the real one is kept |
| Line breaks inside a paragraph are plain line breaks shown through CSS | They are kept as line breaks |

**Not checked yet:** a file saved from a real signed-in chat, and the mark that shows an answer is still being written.

## 3. How it feels to use

Try it in the [clickable mockup](mockup/index.html): open the file in a browser. Its dark strip at the top switches between the situations below.

### Main paths

| You want | You do |
|---|---|
| One answer | Point at the answer and press **Save** beside it. A card shows the document, with crop marks around the same part of the chat. Choose **Preview PDF** (milestone 2) or **Save Markdown**. The toolbar button lists the loaded answers and opens the same card |
| Several messages | Press **Choose several messages** in the save card or the toolbar window, tick messages, choose **Preview PDF** or **Save Markdown**. Shift-click ticks everything in between |
| The whole chat | Start choosing, then press **Select all** |

### Three screens

1. **On the page.** A **Save** button beside the answer you point at. Nothing else appears until you ask. The mockup also had a button on the right edge of the page; it was left out because ChatGPT has its own controls there.
2. **Selection bar**, at the bottom while you choose:

   ```
   3 messages ticked   |   Select all   Preview PDF   Save Markdown   ...   x
   ```

   The `...` menu holds **Copy with formatting**, **Copy as Markdown**, **Untick all** and **Tick the question with each answer**, which is on at first. Ticking an answer then ticks your question too, where you can see it and untick it. What is ticked is exactly what you get. The bar sits just above the message box.
3. **PDF preview**, in its own tab. The document fills the page exactly as it will print. A side panel holds style, page size, title, whether to show the date and link, and, folded away, **Your own look**. Each change shows at once. The main button is **Save as PDF**, which opens the browser's print window. **Edit the text** changes the words on the pages themselves: the document is a list of pieces (`src/preview/edits.ts`), every change makes a new list, and the pages are made again from it, so edits survive another style or paper size.

Style and page choices belong in the preview, because that is where you can see their effect. This keeps the chat page simple.

### What it says in each situation

| Situation | What you see |
|---|---|
| First question, no answer yet | "No finished answer yet. It shows here as soon as ChatGPT has finished writing." |
| Not in a chat | "Open a ChatGPT chat", with **Open ChatGPT** and **Reload this page** |
| Nothing ticked | "Tick what you want to save. Press the box beside each message you want." The save buttons are off |
| Answer still being written | Its tick is off, with "Wait for this answer to finish" |
| **Select all** running | A progress bar, "42 of 105" (or "42 so far" when the page does not say how many there are), and **Stop**. Stopping keeps what was collected |
| Long code, not all on the page | The card says that ChatLeaf scrolls through it when you save, and that Esc stops it. If lines never load: "Some lines of code did not load." **Try again**, **Save anyway**, **Cancel** |
| A picture failed | "1 picture could not be saved." **Try again**, **Save without it** (or **Preview without it**). The file marks where it was. With several messages, it names the message to scroll to, and offers **Save anyway** |
| ChatGPT changed its page | "ChatLeaf cannot read this ChatGPT page yet." **Reload the page**, **Copy page details** (no chat content in it). When the project is public, this should also link to its bug report form |
| Saved | "Saved Jacobian-notes.md", which disappears by itself |

### The two styles

Both use the same blocks and the same page splitting. Only the style sheet differs, plus one small step for **Report**: a question of one line and up to 120 characters becomes a heading, and its pictures move below the words. A longer question would make a poor heading, so it is set as a marked passage. Report uses fonts that are already on the computer (Charter on a Mac, Sitka or Cambria on Windows), so line and page breaks can differ between computers.

The contents of a **Report** sit under the title, and the questions start on a new page. So the contents can grow without moving a question, and the numbers can be filled in after the pages are made. They match the numbers at the foot of each page. The choice appears when there are at least two questions, and is on from three until someone changes it. Entries are links, also in the PDF, and are cut after 120 characters.

### Rules

- Every action works with the keyboard. `Esc` goes back one step and takes the choice that changes nothing. Focus is always visible, never lost, and returns to where the person was typing.
- A message nobody asked for never takes the keyboard.
- Every message says what to do next.
- Buttons say what they do, such as "Save Markdown", never "OK" or "Submit".
- Follow the page's light or dark mode. PDFs are always light, for paper.
- Remember the last choices. There is no setup screen and no settings page.
- Never cover the message box or ChatGPT's own buttons.
- Respect the computer's "reduce motion" setting.

## 4. Architecture

```mermaid
flowchart LR
  subgraph Tab["Website tab"]
    P["Page"] --> A["Site adapter<br>finds and reads parts"]
    U["Our panel<br>ticks and buttons"] --> S["Selection<br>copies of chosen parts"]
    A --> S
    S --> C["Cleaner<br>plain, safe HTML"]
    C --> M["Markdown writer"]
  end
  M --> F[".md, .zip or clipboard"]
  C --> T["Held in memory<br>in the chat tab"]
  T --> R["Preview page<br>style, code colours, equations"]
  R --> D["Browser's Save as PDF"]
```

The main idea is **one clean format in the middle**. The adapter knows about the website and nothing about files. The writers know about files and nothing about the website. When ChatGPT changes, only its adapter changes.

### Parts

| Part | Job | Must not |
|---|---|---|
| `adapter` | List the parts of a page, read one with its pictures, report whether it is loaded or still being written | Change the page |
| `selection` | Keep a copy of each chosen part by `id`, in page order | Depend on the part still being on screen |
| `cleaner` | Build new HTML from an allowed list of tags: headings, lists, tables, code, links, equations, pictures | Pass on scripts, event handlers, styles or buttons |
| `markdown` | Turn clean HTML into Markdown, and pack a `.zip` when there are pictures | Read the page |
| `preview` | Apply a style, colour code, draw equations, split pages, open the print window | Load anything from the internet, except a picture from another website that could not be copied |
| `background` | Open the preview tab beside the chat, and put parts in the binder | Keep anything that was not added to the binder |
| `panel` | The button, ticks and bar, inside a shadow root so the two designs cannot affect each other | Insert anything inside the page's own content |

### The format in the middle

It says "sections", not "messages", so an article fits it as well as a chat.

```ts
type ExportDoc = {
  title: string;
  sourceUrl: string;
  exportedAt: string;
  sections: {
    id: string;
    label?: string;      // "You" or "ChatGPT" for a chat; empty for an article
    kind: "prompt" | "answer" | "content";
    html: string;        // cleaned; equations are <span data-tex data-display>
    omitted: string[];   // for example ["canvas"]
  }[];
  assets: { id: string; name: string; type: string; alt: string; data: Blob }[];
};
```

### How another website is added

```ts
interface SiteAdapter {
  matches(url: URL): boolean;
  label: string;
  listSections(): SectionRef[];              // cheap; may include parts not loaded yet
  readSection(ref: SectionRef): Promise<Section>;
  scroller(): Element;                                               // what Select all scrolls
}
```

- **A site with its own adapter** gets the best result, as with ChatGPT.
- **Any other page** does not use an adapter, because it has no messages. `src/page/` finds the smallest part that holds most of the words, or lets you point at one, and hands it to the same cleaner and writers. Mozilla's Readability library was planned for this. It works on a copy of the page, and we need the page itself, to see what is hidden, what is bold and how large a picture is.
- This uses the `activeTab` and `scripting` permissions (in Firefox only `activeTab`): access to one page, only when you press the button, with no install warning. The store package does not request them, because the [store's rules](https://developer.chrome.com/docs/webstore/program-policies/permissions) forbid asking for permissions a feature does not need yet.

Build only the ChatGPT adapter now. The interface may change when the second one is written.

### What happens on export

1. While you are choosing, every message that passes the screen is copied with its pictures, in memory. A tick then only marks a copy, so it does not matter that the page removes the message later.
   - The order of the chat is put together from overlapping looks at the page. A jump leaves a known gap, and a Shift-click range across it fills up as you scroll past.
   - Pictures on other websites are asked for only when you save.
2. **Select all** scrolls through the chat, copies each message as it loads, then returns to where you were.
   - Scroll positions cannot be trusted: heights change, older messages are added, and the page can jump. So each step holds on to one message, checks how far it really moved, and corrects that.
   - It waits for messages and pictures on the screen before it moves on, and at the top in case older messages arrive.
   - If the ends were not reached, or something never loaded, it says so. It never reports "the whole chat" on a guess.
   - It waits while the tab is hidden, because hidden pages do not load content.
   - Long code is read in pieces. Pieces are joined only where all shared lines are equal and their places agree, because code repeats itself. At the end, the number of lines is checked against the height of the block. When in doubt, the gap is reported.
3. The number copied is compared with the number chosen. Any gap is shown before saving.
4. **Markdown:** the file is made in the tab and downloaded.
5. **PDF:** the preview page asks the chat tab for the text, then for each picture, because one browser message can hold [at most 64 MiB](https://developer.chrome.com/docs/extensions/develop/concepts/messaging). Nothing is written to disk, unless you add it to the binder.
6. The preview page waits for fonts, equations and pictures, then splits the document into pages itself. That is what makes the preview match the PDF. It keeps a heading, a question, or a line ending in a colon together with what follows. A table or code block longer than half a page is split between rows or lines, and a table repeats its header. A shorter one moves to the next page whole. Refreshing the preview works while the chat is open.
7. The chat tab keeps the last five documents in memory. Closing or reloading it drops them.

### The binder

1. **Add to binder** sends the cleaned part to the background script, one picture at a time, which writes it to IndexedDB in the extension's own storage. This needs no permission.
2. The binder is the preview page with another source. All parts are one list of blocks, and each block knows its part. So moving, renaming, removing and editing share one Undo.
3. A part added while the binder is open is put at the end of every step in the history, so Undo never removes it.
4. Changes are written a moment after they are made. A part that was taken out is only marked, and deleted when the binder is closed and it, the toolbar window or the browser opens next. A second binder tab is refused, so two tabs cannot overwrite each other.
5. Private windows are refused, because what is added there must not outlive them.

## 5. Decisions

| Decision | Why | What we give up |
|---|---|---|
| **PDF through the browser's print window** | Real text, good page breaks, no extra permission | One more click on "Save" |
| Not Chrome's `debugger` permission | It could save a PDF without that click, but it shows a [warning bar in every window](https://developer.chrome.com/docs/extensions/reference/api/debugger) and asks for access to all websites | Silent saving |
| Not a picture-based PDF library | Text becomes an image: large, blurry and not searchable | |
| **Read the page, not ChatGPT's private API** | The API needs your session token, is undocumented, and sits worse with OpenAI's terms | Long chats must be scrolled |
| **Recreate the look, do not copy the page's CSS** | Page styles use generated names, may be in dark mode, and are not made for paper | It will be close to ChatGPT's look, not identical |
| **Clean HTML in the middle**, not a custom tree | The Markdown library and the preview both accept HTML already | A little less control |
| **The preview asks the chat tab** for the document | Private text never reaches the disk, and there is nothing to clean up. The binder is the one exception, and only for parts you add to it | A preview cannot be refreshed after its chat is closed |
| Ticks float in our own layer | ChatGPT removes and redraws message content while you scroll | We must track positions |
| Do not press ChatGPT's own Copy button | It overwrites your clipboard and breaks if the button moves | But it is a useful **test**: none of its words should be missing from ours. On newer answers it drops bold, headings and links, so ours should be better |

### Tools

| Need | Choice | Licence |
|---|---|---|
| Extension framework | WXT with TypeScript. It also makes the Firefox version | MIT |
| Panel and preview | Plain TypeScript and CSS. Too small to need React | |
| HTML to Markdown | Turndown, with our own table rule. The cleaned input is simple enough that no plugin is needed | MIT |
| Equations | KaTeX, packed inside the extension | MIT |
| Code colours | highlight.js, common languages only | BSD-3-Clause |
| Zip files | fflate | MIT |
| Tests | Vitest and Playwright | MIT, Apache-2.0 |

### Permissions

```json
{
  "permissions": ["storage"],
  "content_scripts": [{ "matches": ["https://chatgpt.com/*"] }]
}
```

`storage` remembers your choices. It is not requested yet: the preview keeps its own choices without it. Chrome will also tell people that the extension can read and change data on chatgpt.com, which cannot be avoided. Saving a file and opening our own page need no permission.

### Folders

```
ChatLeaf/
  entrypoints/     one file per website, page.ts (any other page), background.ts, popup/, preview/
  src/
    adapters/      what we know about each chat website; the only files with their selectors
    core/          cleaner, Markdown, formatted copy, pictures, scrolling, long code
    page/          any other website: find a part, pick one, read it
    panel/         the button, card, ticks and bar on the page
    preview/       styles, page splitting, contents, editing, your own look, the binder
  tests/           unit/, browser/, firefox/, linux/, fixtures/
  store/           texts, images and checks for the Chrome Web Store
  docs/            this plan and the mockup
  LICENSE  README.md  CHANGELOG.md  CONTRIBUTING.md  PRIVACY.md
```

`core` uses nothing from `adapters` or `panel`, so it can be tested without a browser extension.

### Open source

- **MIT licence.** It is short, well known, and fits every library above. Their notices go into the package.
- **CONTRIBUTING.md** explains the two most likely contributions: fixing the ChatGPT adapter and adding a website.
- **Test pages must be chats you wrote for testing.** No private chats, and no other people's shared chats, in the repository.
- **Issue forms** warn people not to paste private chats.
- A version tag makes GitHub build the extension and draft a release with it, so people can install it without the store. Running the tests on GitHub for every change is still to do.

## 6. Build order

Each milestone ends with something you can check.

| # | Build | Done when |
|---|---|---|
| 0 | **Check the signed-in page**, and make a clickable mockup of the three screens | Section 2 has no unchecked items, test pages are saved, and you are happy with the mockup |
| 1 | Adapter, cleaner, Markdown writer, and **Save** on one answer, with pictures | No word from ChatGPT's own Copy button is missing. Pictures open from the `.zip`. **Built 31 December 2026**, checked on public shared chats, and on an invented copy of the signed-in app |
| 2 | Preview page with the **Chat** style | A 10-page PDF with code, a wide table, equations and pictures has nothing cut off, and its text can be selected. **Built 31 December 2026**, and checked with a difficult 14-page test document in A4 and Letter |
| 3 | Selection bar and ticks | You can tick messages far apart in a long chat, and all of them are exported in order. **Built 31 December 2026**, and checked on an invented 120-message chat that removes messages as you scroll |
| 4 | **Select all** | A 100-message chat exports 100 messages. Stopping midway works. **Built 31 December 2026**, and checked on invented chats of 100 and 120 messages that load late, change height, add older messages and jump to the end |
| 4b | Complete long code | Every line of a 1,600-line code block is saved. **Built 31 December 2026**, and checked with the real CodeMirror editor on an invented chat |
| 5 | **Report** style, all messages in section 3, keyboard use (**built 31 December 2026**; still to do: watch someone new use it) | Someone who has never seen it saves a PDF without help |
| 5b | Contents page for **Report** | Every page number is right, on screen and in the PDF. **Built 31 December 2026**, and checked with 60 questions in A4 and Letter |
| 6 | README, licence, contributing guide, privacy policy, icon | Public on GitHub and submitted to the Chrome Web Store. **Prepared 31 December 2026** in `store/`: texts, privacy answers, images, package check and a release checklist. Nothing is online yet |
| 7 | Any website | An article and a documentation page both export well. **Built 31 December 2026**, and tried on eight real public pages in Chrome |

You have a tool you can use yourself after milestone 2. Milestone 4 is the hardest. If it proves unreliable, version 1 can ship with ticking only.

### Tests

- **Unit:** saved test pages go in, and the expected Markdown comes out.
- **Browser:** Playwright loads the extension on a test page that also removes messages when scrolled, like the real one.
- **By hand before each release:** a short checklist on the live site, because only that shows a page change.

## 7. Risks

| Risk | Plan |
|---|---|
| **ChatGPT changes its page.** This is certain to happen | One selector file, with the old markers kept as a fallback. If no messages are found in a chat, say so instead of saving an empty file |
| **OpenAI's terms.** You own your output, but the [terms](https://openai.com/policies/row-terms-of-use/) also forbid people to "automatically or programmatically extract data or Output". Being free and open source does not change that, and other exporters existing is not permission | Export only what the person chose, only on their click, only from the open chat. No private API and no bulk export. This lowers the risk but does not remove it. **Select all** is the most exposed feature. Decided on 31 December 2026: version 1 keeps it, and the higher risk is accepted |
| **The name.** OpenAI's [brand rules](https://openai.com/brand/) do not allow "ChatGPT" or "GPT" in a product name, or its logos. "ChatLeaf" also suggests chats only, which will not suit "any website" | Choose the final name before milestone 6. Say "works with ChatGPT" only in the description, and state that we are not connected to OpenAI |
| **"Any website" grows without limit** | It starts only after version 1 is released. One general adapter; special ones only for sites people ask for |
| **Large exports with many pictures** | Send pictures one at a time, show progress, and test with 50 pictures |
| **Other people's content.** Articles and pictures may be under copyright | Always keep the source link available in the document. Never get around paywalls or logins |
| **Store review** | Few permissions, all code inside the package, one clear purpose, and a privacy policy saying that nothing leaves the computer |
| **Harmful content in a page** | The cleaner builds from an allowed list, and links may only be `http`, `https` or `mailto` |
