---
"@edenapp/sdk": minor
---

Eden keeps an in-memory history of the last 50 notifications that the user dismissed or that timed out, and clears it when a different user starts a session. The notification display provider reads and edits it with `notification.history`, `notification.historyRemove`, and `notification.historyClear`, and receives the full list through the `notification/history-changed` event. `notification.dismissed` now requires a `reason`: `"dismissed"`, `"timeout"`, or `"action"`.
