---
"@edenapp/sdk": patch
---

**Force open** on the "File picker is busy" notification now delivers the selection to the app that opened the picker. A busy open no longer fails: it waits for **Force open** and ends as cancelled if the notification is dismissed.
