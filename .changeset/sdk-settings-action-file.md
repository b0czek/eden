---
"@edenapp/sdk": minor
"@edenapp/types": minor
---

A Settings panel action can declare `file` to make the operator pick a file for it. Settings opens the file picker and sends the picked location; Eden resolves it as the session user, accepts only the declared extensions, and gives the handler the file. `file.withPath` keeps the file's volume mounted while the provider works with its real path, also in a job that outlives the action, until the panel registration is released.
