# Project index

Start here after [AGENTS.md](../AGENTS.md). Open just the row that applies and follow its code pointers. The full chat history is rarely needed to understand a feature.

| If you’re working on | Read first | Code or test to open next |
| --- | --- | --- |
| Board, deal format, filters, search, calendar, responsive UI | [Board and drawers](architecture.md#board-and-drawers) | [App.jsx](../src/App.jsx), [model.js](../src/model.js), [style.css](../src/style.css), [format tests](../test/format.test.js), [search tests](../test/search.test.js) |
| Notion properties, deal writes, follow-ups, daily sync | [Deal data contract](deals.md) | [notion.js](../server/notion.js), [Notion tests](../test/notion.test.js), [follow-up tests](../test/follow-up.test.js) |
| Gmail and Instagram links, replies, files, duplicate URLs | [Conversations and files](architecture.md#conversations-and-files) | [API routes](../server/index.js), [Gmail](../server/gmail.js), [Instagram](../server/instagram.js), [drawer components](../src/GmailAttachments.jsx), [link helpers](../src/messageLinks.js) |
| Instagram or TikTok analytics | [Analytics](architecture.md#analytics) | [Overview](../src/InstagramOverview.jsx), [shared model](../src/analytics.js), [Instagram tests](../test/instagram.test.js), [TikTok tests](../test/tiktok.test.js) |
| Local server, OAuth setup, environment or Vercel | [Setup and deployment](../README.md) | [Environment template](../.env.example), [Vite proxy](../vite.config.js), [Vercel routing](../vercel.json), [function entry](../api/index.js) |
| Why a recent behavior changed | [Recent changes](changes.md) | Use `git show <commit>` or `git log -8 -- <path>` for implementation history |

## Continue in a new chat

Open a new chat in this same project. A short starting message is enough:

> Read AGENTS.md and follow the project index for this task. I want to [describe the change].

If you switch checkouts, make sure the new checkout contains these docs. When a change alters a product decision, workflow, or data contract, update the affected section and add a short entry to [recent changes](changes.md). Keep temporary notes and logs out of the index.
