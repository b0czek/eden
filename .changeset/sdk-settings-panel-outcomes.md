---
"@edenapp/sdk": minor
"@edenapp/types": minor
---

Settings panel providers can tell the operator more about actions. A handler can fail with `SettingsPanelActionFailure` to show a localized title, detail, and field messages, with an outcome of `rejected`, `failed`, or `unknown`. Button, toggle, input, and dialog nodes accept `confirm`, a confirmation with a title, body, tone, and button labels. It replaces the button-only `confirmation` text, which still works but is deprecated. Interactive nodes and collection items accept a `disabledReason` that Settings shows with the control, and Eden gives nodes disabled for a missing grant a standard reason. Status nodes accept `progress` and `format: "code"` for monospace values that the operator can expand.
