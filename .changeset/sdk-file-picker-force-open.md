---
"@edenapp/sdk": patch
"com.eden.toaster": patch
---

A file picker opened while another picker is open no longer fails. It waits and opens when the current picker closes, or at once on **Force open**, and the selection goes to the app that opened it. Dismissing the "File picker is busy" notification cancels the waiting picker. Host code can remove a notification it pushed with `removeNotification`, and the toaster hides removed notifications.
