# Contributing

## How the code is arranged

```
page  ->  adapter  ->  cleaner  ->  clean HTML  ->  Markdown writer  ->  file
```

| Folder | What it holds |
| --- | --- |
| `src/adapters/` | What ChatLeaf knows about each website. `chatgpt.ts` is the only file with ChatGPT selectors |
| `src/core/` | The cleaner, the writers and the format between them. It knows nothing about any website |
| `src/panel/` | What people see and press |
| `entrypoints/` | Where the browser starts the extension |
| `store/` | Texts, images and checks for the Chrome Web Store |

## ChatGPT changed its page

Most fixes are in `src/adapters/chatgpt.ts`.

1. Find what changed with the browser's inspector.
2. Change `tests/fixtures/chat.html` to match, so the tests fail.
3. Change the adapter until they pass.
4. Do not select by class name. ChatGPT's class names are generated and change often.

## Adding a website

Write an adapter that follows `src/adapters/types.ts`, list it in `entrypoints/content.ts` with its address, and add a fixture.

## Test chats

Use only text you invented. **Never put a private chat, or anyone else's shared chat, in this repository or in an issue.**

## Before you send a change

```bash
npm run check && npm test && npm run build && npm run test:browser
```
