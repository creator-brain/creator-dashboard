# Deal data contract

## Notion tracker

- Active tracker is [💌 Collab Tracker](https://app.notion.com/p/41f6590bd48c809da4bbf8969aa372bd), data source `8206590b-d48c-825b-ac32-07e2152ec3e1).
- [Deal board view](https://app.notion.com/p/41f6590bd48c809da4bbf8969aa372bd?v=48e6590bd48c836e82af8832cd48769c) is a reference for operators. The React API queries the data source and handles board scoping and filters client-side.
- The older tracker `a21494cc…` and its data source `b11f8a2d…` are legacy.

| Notion property | Type | App contract |
| --- | --- | --- |
| Brand | Title | Display name. Strip markup before rendering. |
| Status | Select | Inbound, Production, and Wrap-up states are in [model.js](../src/model.js). `Follow up - 14+ days` is a real status. |
| Deal Type, Platforms | Multi-select | The app reads arrays of option names. Deal Type accepts an array on write. |
| Format | Select | `Livestream` or `UGC video`. Editable in the drawer. When empty, `guessFormat()` checks Deal Type first, then Platforms and names. |
| Agency / Platform, Contact | Text or contact field | Agency / Platform helps infer source and livestream. Contact supplies an Instagram handle for matching. |
| Fee, Next Step, Product | Text | Fee and Next Step are editable from the drawer. Product is read for display and search. |
| Deliverables, Comments | Text | Tracker fields used by the external workflow and available for analysis. |
| Deadline | Date | UGC uses a date. Livestream slots can have start and end times in Singapore time. |
| Last Activity | Date | Conversation activity. Link and reply actions can advance it. Metadata edits preserve it. |
| Last Edited | Last edited time | Read-only Notion timestamp. Fallback when Last Activity is absent. |
| Gmail Thread | URL | Linked Gmail conversation. |
| Instagram Conversation ID | Text | Graph API conversation ID. An older value starting with a handle such as `@brand` can be used for matching. |
| Has | Multi-select | `Attachments` and `Links` indicators for deal cards. Publishing the UI does not modify the schema. |
| Status 1 | Status | Legacy property. The app uses `Status`. |

## Sources and linking

[Source inference](../src/model.js) checks both saved links independently. A deal with both links gets Email and Instagram pills, matches either filter, and opens both panels. If neither link is present, a WhatsApp mention in Agency / Platform takes precedence over an Instagram mention. All other deals show Unknown.

Instagram auto-linking looks for a unique exact handle match on eligible unlinked Instagram deals. The server rechecks the contact and existing link before writing. The drawer also supports manual selection. Gmail validates that the connected account can read a newly supplied link before saving it. [Notion adapter](../server/notion.js), [API routes](../server/index.js).

## Read and write paths

```mermaid
flowchart TD
    Board["Board requests deals"] --> Query["Paginate the Notion data source"]
    Query --> Check{"Awaiting brand for 14 days?"}
    Check -->|No| Return["Return current deal models"]
    Check -->|Yes| Recheck["Fetch the current page and recheck eligibility"]
    Recheck -->|Still eligible| Patch["Update status to Follow up - 14+ days"]
    Recheck -->|Changed| Return
    Patch --> Return
```

`GET /api/deals` can write follow-up statuses as part of reconciliation. Use the Notion data-source query directly for read-only analysis. The local server also reconciles every 15 minutes. The follow-up rule prefers Last Activity, falling back to Last Edited, and preserves the existing activity date. A failed update returns a warning and preserves the prior status.

The drawer lazily reads page blocks and renders notes as Markdown with raw HTML disabled. It excludes the bot’s `Email history` section from the notes area. The UI queues optimistic edits and rolls back a failed edit. The server validates the page belongs to the active data source before updating its properties. Conversation reads can update `Has` without changing Last Activity.

## External daily sync

The Claude desktop task `brand-collab-tracker-refresh` normally runs around 09:11 Singapore time while the desktop app is open. It reads Gmail and writes deal records and email-history notes to Notion. It sets Format on new rows only. Its prompt is outside this repo at `~/.claude/scheduled-tasks/brand-collab-tracker-refresh/SKILL.md`, and its tracker reads use the view mode. Changes to that bot require explicit approval.
