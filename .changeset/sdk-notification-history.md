---
"@edenapp/sdk": minor
---

Eden keeps an in-memory history of the last 50 notifications that the user dismissed or that timed out, and clears it when a different user starts a session. The toaster shows this history in a Notifications drawer that opens from a shell tray button, whose badge counts the timed-out notifications that the user did not see yet. While the drawer is open, toasts that have a timeout and no actions go into it. The notification display provider reads and edits the history with `notification.history`, `notification.historyRemove`, and `notification.historyClear`, and receives the full list through the `notification/history-changed` event. `notification.dismissed` now requires a `reason`: `"dismissed"`, `"timeout"`, or `"action"`.
