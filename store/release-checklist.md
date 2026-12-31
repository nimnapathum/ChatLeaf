# Release checklist

Work from top to bottom. Nothing here has been done online yet.

## 1. Decide

- [ ] **The name.** "ChatLeaf" is a working name. Search the Chrome Web Store and the web for it. It should also suit other websites, if you want those later. Changing it after release confuses people.
- [x] **The terms of ChatGPT.** OpenAI's [terms](https://openai.com/policies/row-terms-of-use/) forbid people to "automatically or programmatically extract data or Output". ChatLeaf saves only the open chat, only on a click, but that lowers the risk and does not remove it. **Select all** is the most exposed part. Decided on 31 December 2026: version 1 keeps it, and the higher risk is accepted. It stays limited to the open chat, starts only on a click, and can be stopped.
- [ ] **What people see about you.** The store shows a publisher name and a contact email. Use an address you do not mind being public. It cannot be changed after the account is made.

## 2. Test on real chats

The automatic tests use invented chats only. Do these in your own signed-in ChatGPT, with the version you will upload:

- [ ] Save one answer as PDF and as Markdown. Compare with the chat: text, table, code, equation, picture.
- [ ] Save an answer with code much taller than the screen. Compare the first, middle and last lines.
- [ ] Tick a few messages far apart, then **Preview PDF**.
- [ ] **Select all** in a long chat. Check the first and last message.
- [ ] Report style: click an entry in the contents, in the preview and in the saved PDF.
- [ ] A public shared chat, while signed out.
- [ ] **Edit the text**: change a word, remove a paragraph, add a note at the top, undo, and save the PDF.
- [ ] **Binder**: add answers from two chats, change the order, close the tab, open it again, save the PDF, and empty it.
- [ ] Dark mode, a narrow window, and the keyboard only.
- [ ] Claude and Gemini, before the store package includes them: code, equations, pictures you uploaded and made, and Select all in a long chat. Then change `wxt.config.ts`, the store texts and `PRIVACY.md`.
- [ ] Saving any website, before the store package includes it: explain `activeTab` and `scripting` in `privacy-answers.md`, and allow them in `check-package.mjs`.
- [ ] Paste a formatted copy into Word, Google Docs and an email.
- [ ] Microsoft Edge, and a Windows computer if you can borrow one. Chromium and Firefox on Linux are tested by `npm run test:linux`.
- [ ] Someone who has never seen ChatLeaf saves a PDF without help.

## 3. Make the project public

The store needs a public address for the privacy policy, and people need a place to report problems.

- [ ] Create a public repository and upload the project. `dist` and `node_modules` stay out by themselves.
- [ ] Turn on issues.
- [ ] Fill in the `[square brackets]` in `listing.md` and `privacy-answers.md`.
- [ ] Add the address of the issues page to the **Something wrong?** window, `README.md` and `PRIVACY.md`.

## 4. Build version 1

- [ ] Set the version:

```bash
npm version 1.0.0 --no-git-tag-version
```

- [ ] Run every test:

```bash
npm run check && npm test && npm run build && npm run test:browser
```

- [ ] Make the images again if anything on screen changed. Look at each one:

```bash
npm run store:images
```

- [ ] Make the package and check it. Nothing may be left under "Still to fill in":

```bash
npm run zip && npm run store:check
```

## 5. Upload

Only you can do these steps, because they need your Google account, a payment and your agreement.

- [ ] Turn on 2-Step Verification for the Google account. The store requires it.
- [ ] [Register as a developer](https://developer.chrome.com/docs/webstore/register). There is a one-time fee, and an agreement to accept.
- [ ] Say whether you are a trader. A trader's contact details are shown to the public. Read the [store's explanation](https://developer.chrome.com/docs/webstore/program-policies/trader-disclosure) first.
- [ ] Upload `dist/chatleaf-1.0.0-chrome.zip`.
- [ ] Copy in the texts from `listing.md` and the answers from `privacy-answers.md`, and add the images.
- [ ] If the form offers it, choose a visibility that only people with the link can find, and test the store version first.
- [ ] Untick automatic publishing when you submit. After approval you have 30 days to publish it yourself.

The store says that most reviews take a few days, and some a few weeks.

## 6. After it is approved

- [ ] Install it from the store on a clean browser profile and save one answer.
- [ ] Publish. Change the status line in `README.md`, and add the store link.
- [ ] In the first weeks, open a chat every few days. When ChatGPT changes its page, start with `CONTRIBUTING.md`.

## A release on GitHub

This is apart from the store, and works before it. The file on GitHub has all websites; the store package has only ChatGPT.

1. Raise the version, for example with `npm version 0.16.0 --no-git-tag-version`. Add a part for it to `CHANGELOG.md`: that becomes the text of the release.
2. Run every test, because GitHub runs only the quick ones. Then commit and push `main`.
3. Push a tag with the same number:

```bash
git tag v0.16.0 && git push origin v0.16.0
```

4. After a few minutes, open the **Releases** page on GitHub. Read the draft, try its zip, and press **Publish release**. Nobody else sees it before that.

If no draft appears, the **Actions** page says why. A version below 1.0.0 is marked as a pre-release.

## For each update

Raise the version, repeat steps 2 and 4, then upload the new package. If ChatLeaf starts to read, keep or send anything new, change `PRIVACY.md`, `privacy-answers.md` and the note in the extension first.

## If the store refuses it

The message names the rule. The likeliest ones for ChatLeaf:

| Reason | What to do |
| --- | --- |
| Trademark or impersonation | Take "ChatGPT" out of the first line of the description. Keep "not connected to OpenAI" |
| Data handling not declared | Compare the Privacy tab with `privacy-answers.md` |
| It did not work for the reviewer | Add a public shared chat with invented text to the test instructions |
