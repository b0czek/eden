---
"@edenapp/sdk": minor
---

Apps can declare global actions in the manifest `actions` field, with a label, description, icon, default keys, and a `whenStopped` policy. Eden validates the declarations, and apps with the `action/read` permission list every installed app's actions with `action.list()`.
