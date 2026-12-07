---
"@edenapp/sdk": patch
"@edenapp/scripts": patch
"@edenapp/types": patch
---

The `storage` section in `eden.config.json` seeds initial values into an app's own storage (`eden.db`). Eden applies it once and does not overwrite keys that already exist.
