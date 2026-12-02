---
"@edenapp/sdk": patch
"com.eden.toaster": patch
---

A file picker opened while another view's picker is open no longer fails. It waits and opens when the current picker closes, or at once on **Force open**, and the selection goes to the app that opened it. Dismissing the "File picker is busy" notification cancels the waiting picker, and the notification goes away when the picker stops waiting.
