# Answers for the Privacy tab

The store checks these against what the extension does. If ChatLeaf changes, change them too.

## Single purpose

```text
ChatLeaf saves the messages a person chooses in their open ChatGPT chat as a PDF or Markdown file on their own computer.
```

## Permissions

The extension requests none, so there is nothing to explain for each one. The form may still ask about access to a website, because ChatLeaf runs on chatgpt.com:

```text
ChatLeaf runs only on https://chatgpt.com/*. It needs to be on that page to show its Save button beside each answer and to read the messages the person chooses to save. It does not run on any other website.
```

## Remote code

**No, I am not using remote code.** Everything ChatLeaf runs is inside the package.

## Data usage

The store wants data handling declared even when everything stays on the computer. These are the careful answers. The form's own list may use slightly different names.

| Kind of data | Tick it? | Why |
| --- | --- | --- |
| Website content | **Yes** | It reads the text and pictures of the messages that are saved |
| Personal communications | **Yes** | A chat can be personal, so it is safer to declare it |
| Names, addresses, health, payments, passwords, location, web history, activity | No | ChatLeaf does not look for these or record them |

The binder keeps the parts a person adds, with their addresses, in the browser until they are taken out. That is website content that never leaves the computer, so the answers above stay the same.

Then tick all the statements. They are true for ChatLeaf:

- It does not sell or transfer data to others.
- It does not use data for anything but its single purpose.
- It does not use data to decide on credit or lending.

## Privacy policy

[public address of PRIVACY.md]

## Test instructions for the reviewer

```text
No account for ChatLeaf is needed. You need a ChatGPT chat with at least one finished answer.

1. Open a chat on https://chatgpt.com. If it was already open, reload it once.
2. Point at an answer and press Save beside it.
3. Press Preview PDF. A new tab shows the pages. Save as PDF opens the browser's print window.
4. Back in the chat, press Save again, then Save Markdown. A file goes to your downloads.
5. Press Save, then Choose several messages. Tick a few, or press Select all, then Preview PDF.
6. Press Save beside an answer, then Add to binder. Do the same in another chat. Press Open binder, change the order, and press Save as PDF.

A public shared chat (https://chatgpt.com/share/...) also works, without signing in.
```
