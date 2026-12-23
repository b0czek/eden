---
"@edenapp/babel": minor
"@edenapp/sdk": minor
"@edenapp/client": minor
---

`@edenapp/babel` includes the shared `common.*` labels instead of loading them from the system, so they are available without a host, fall back to English, and can be replaced by an app's own `common.*` translations. Import them from `@edenapp/babel/common`. The `i18n/get-common` command and `loadCommonTranslations` are removed: rebuild apps that use an older `@edenapp/babel`.
