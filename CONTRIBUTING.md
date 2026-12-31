# Contributing

## How the code is arranged

```
page  ->  adapter  ->  cleaner  ->  clean HTML  ->  Markdown writer  ->  file
```

| Folder | What it holds |
| --- | --- |
| `src/adapters/` | What ChatLeaf knows about each website. `chatgpt.ts`, `claude.ts` and `gemini.ts` are the only files with their selectors |
| `src/core/` | The cleaner, the writers and the format between them. It knows nothing about any website |
| `src/page/` | Any other website: finding the main part, picking one, reading it, and its equations |
| `src/panel/` | What people see and press on the page |
| `src/preview/` | The PDF preview: styles, splitting into pages, contents, editing, your own look, and the binder (`binder-page.ts`, `bound.ts`) |
| `entrypoints/` | Where the browser starts the extension |
| `tests/unit/` | Quick tests without a browser |
| `tests/browser/` | The built extension in Chrome. Helpers are in `support/` |
| `tests/firefox/`, `tests/linux/` | The same in real Firefox, and both on Linux |
| `.github/` | Drafts a release when a version tag is pushed |
| `tests/fixtures/` | Invented pages, built like the real ones |
| `store/` | Texts, images and checks for the Chrome Web Store |
| `docs/` | The plan, the decisions behind it, and the first mockup |

## ChatGPT changed its page

Most fixes are in `src/adapters/chatgpt.ts`.

1. Find what changed with the browser's inspector.
2. Change `tests/fixtures/chat.html` to match, so the tests fail.
3. Change the adapter until they pass.
4. Do not select by class name. ChatGPT's class names are generated and change often. Gemini has its own tags, such as `<user-query>`; use those first. Claude names its parts with `data-testid`.

## Adding a website

Write an adapter that follows `src/adapters/types.ts`, give it an entrypoint like `entrypoints/gemini.content.ts` with its address, and add a fixture.

## A page is saved badly

`src/page/find-part.ts` chooses the part, and `src/page/read-part.ts` reads it. Add the difficult piece to `tests/fixtures/article.html`, so that the tests fail, then change the rules until they pass. Keep the rules general: they must not name one website.

## Test chats

Use only text you invented. **Never put a private chat, or anyone else's shared chat, in this repository or in an issue.**

## Before you send a change

Add a line to `CHANGELOG.md` when people will notice the change.

```bash
npm run check && npm test && npm run build && npm run test:browser
```

If you changed the preview or how files are saved, run the Firefox tests too; the README lists them. Browsers disagree about small heights, such as an empty line of code.
