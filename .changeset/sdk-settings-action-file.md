---
"@edenapp/sdk": minor
"@edenapp/types": minor
---

A Settings panel action can declare `file` to make the operator pick a file for it. Settings opens the file picker and sends the picked location; Eden resolves it as the session user, follows links, and accepts only a regular file with a declared extension. `file.withPath` gives the provider the file's real path and keeps its volume mounted while that work runs, also in a job that outlives the action. Releasing the panel registration interrupts that work.
