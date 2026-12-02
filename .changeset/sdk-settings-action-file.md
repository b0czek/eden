---
"@edenapp/sdk": minor
"@edenapp/types": minor
---

A Settings panel action can declare `file` to make the operator pick a file before it runs. Eden opens the file picker for Settings, accepts only the declared extensions, and gives the handler the picked file. While the handler runs, `file.withPath` keeps the file's volume mounted while the provider works with its real path. Cancelling the picker runs nothing.
