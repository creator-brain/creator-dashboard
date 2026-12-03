# Architecture

```mermaid
flowchart LR
    User["Creator or operator"] --> UI["React dashboard"]
    UI --> API["Express API"]
    API --> Notion["Notion deal tracker"]
    API --> Gmail["Gmail API"]
    API --> Meta["Meta Graph API"]
    API --> TikTok["TikTok Display API"]
    Sync["Separate desktop sync"] -->|Reads| Gmail
    Sync -->|Writes| Notion
```

Locally, Vite serves React and forwards `/api` requests to Express on port 3001. On Vercel, the static Vite build and the Express function share the production origin. The [legacy HTML artifact](../collab-pipeline.html) is separate from the React app.

## Board and drawers

[App.jsx](../src/App.jsx) owns filters, navigation, optimistic updates, calendar, and drawers. [model.js](../src/model.js) owns status groups, search ranking, Singapore date rules, and source and format inference. Overview is the default page. The Deal Board uses the Notion `Format` property to place deals in the UGC Videos or Livestreams tab. The tabs share one data source. Completed or missed deals appear in Archive and remain searchable.

The sidebar and narrow-screen navigation switch between Overview and Deal Board. Drawers enter from the right on larger screens and open as bottom sheets on phones. Phone calendar cells show deadline counts and open a day preview. The board scrolls horizontally, filters stay within the phone viewport, and drawer and menu motion follows the reduced-motion preference. The visual rules live in [style.css](../src/style.css).

## Conversations and files

```mermaid
flowchart TD
    Page["Deal with saved conversation links"] --> Sources["Source pills and matching filters"]
    Sources -->|Gmail Thread| Email["Gmail conversation panel"]
    Sources -->|Instagram Conversation ID| Instagram["Instagram conversation panel"]
    Email --> GmailSession["Browser Gmail OAuth session"]
    Instagram --> MetaSession["Browser Instagram inbox session"]
    GmailSession --> GmailAPI["Read thread or draft and send a reply"]
    MetaSession --> MetaAPI["Read recent DMs and reply within provider limits"]
```

Both panels can appear for one deal. Their sessions are independent. Gmail uses an encrypted HTTP-only cookie for the refresh token. Instagram unlocks one configured professional account with an inbox code and a signed HTTP-only cookie. Meta may reject a reply even when a recent incoming message is visible.

The API checks the linked conversation before serving its files. Gmail and Instagram share first-page PDF thumbnails and grouped links. Other supported media can preview inline. Unsupported or unavailable media can fall back to the provider. Links are deduplicated by normalized URL within each conversation. [API routes](../server/index.js), [Instagram panel](../src/Instagram.jsx), [attachment UI](../src/GmailAttachments.jsx), [link helpers](../src/messageLinks.js).

The board’s attachment and link badges come from Notion’s `Has` field. A dual-source thread load adds indicators it discovers and preserves existing indicators that may belong to the other thread. See [deal data contract](deals.md#sources-and-linking).

## Analytics

[Overview](../src/InstagramOverview.jsx) renders separate Instagram and TikTok sheets. The [shared analytics model](../src/analytics.js) gives both providers common shapes while retaining unavailable metrics as missing.

- Instagram loads account and content analytics separately. The date range controls trends, and follower demographics use Meta’s current-month window. Per-post engagements sum likes, comments, shares, and saves. Rate divides engagements by reach. [Meta integration](../server/instagram.js).
- TikTok Display API supplies account totals and lifetime counters for the latest 15 public videos. Those counters cannot establish daily or weekly engagement by themselves. [TikTok integration](../server/tiktok.js).

The [setup guide](../README.md) covers provider configuration. Deal research uses a read-only tracker export outside the app.
