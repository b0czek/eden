---
"@edenapp/sdk": patch
---

Completed operations no longer block new work. When an app reaches its operation capacity, Eden drops that app's oldest completed operations without a request key, if they completed more than ten seconds ago, instead of rejecting the new operation.
