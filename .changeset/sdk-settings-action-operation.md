---
"@edenapp/sdk": minor
"@edenapp/client": minor
"@edenapp/types": minor
---

Settings panel actions run as Eden operations, so an action can take longer than ten seconds. Before, the IPC deadline stopped any action after ten seconds and Settings showed that the operation failed. An action keeps running when Settings closes, and logout and shutdown wait for it to end.

`eden.settings.action()` in `@edenapp/client` now resolves to an operation instead of the action's response. Await `result()` on it to get the `SettingsPanelActionResponse`.
