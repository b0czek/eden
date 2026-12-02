---
"@edenapp/solid-kit": minor
---

Dialogs accept an abort `signal`. When it aborts, the dialog closes as cancelled, or leaves the queue if it is not open yet, so a dialog does not outlive the component that opened it.
