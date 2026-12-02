---
"@edenapp/sdk": minor
"@edenapp/types": minor
---

Settings panel action handlers can fail with `SettingsPanelActionFailure` to tell the operator why an action failed. The Settings app shows its localized message, and an optional detail, in the panel's failure notice. Other failures still show only "Operation failed". `SettingsPanelError.message` is now `SettingsPanelLocalizedText`, and the error has an optional `detail`.
