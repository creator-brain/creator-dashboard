# Recent product changes

These notes capture behavior that a new chat should be able to pick up from the code. Git holds exact revisions and release ordering.

| Area | Decision and current behavior | Implementation history |
| --- | --- | --- |
| Deal format | The editable Notion Format decides which board tab shows a deal. Rows without Format use the existing fields to infer it, with Deal Type taking priority. | `e61afc3` |
| Dual-source deals | A linked Gmail thread and Instagram conversation both count as sources. Both pills, filters, and drawer panels are available on the same card. | `ad11912` |
| Responsive layout | Drawers open as bottom sheets on phones and side panels at larger widths. Board columns snap on phones, filters fit on-screen, and mobile calendar cells show counts. Motion is reduced when requested by the browser. | `4201817`, `43a26f3` |
| Inbox access | Instagram uses a four-digit code with leading zeroes allowed. The server limits failed attempts per IP within each instance and signs sessions using server credentials. The dashboard’s deployment access policy is in the [setup guide](../README.md#vercel). | `b3adb29` |
| Attachments and links | Gmail and Instagram share file and link presentation. Previewable files open inline, Instagram media can retrieve a fresh provider URL through the server, and card indicators reflect Notion’s `Has` property. | `87ae5db`, `df6d200`, `297ce59`, `074efe7`, `55ebfc9` |
| Overview and analytics | Overview is the landing page, with separate platform sheets. Instagram distinguishes account insights from content performance. TikTok normalizes Display API data without turning lifetime counters into time series. | `55ebfc9`, `2018875` |
| Instagram inbox on deal cards | The drawer can find a conversation from the stored contact handle, save the conversation ID, show recent messages, and reply when Meta allows it. | `fc757fe`, `2b72664` |

For upcoming work, record the user-facing decision and the affected entry points. Keep credentials, mail contents, live deal exports, and transient debugging notes outside these docs.
