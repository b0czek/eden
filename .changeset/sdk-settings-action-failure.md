---
"@edenapp/sdk": minor
"@edenapp/types": minor
---

Settings panel action handlers can fail with `SettingsPanelActionFailure` to tell the operator why an action failed. The Settings app shows its localized notice, and an optional detail, in the panel's failure notice. Other failures still show only "Operation failed".
