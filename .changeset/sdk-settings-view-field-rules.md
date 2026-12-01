---
"@edenapp/sdk": patch
---

Settings now checks every `validation` rule of panel input nodes and dialog fields, including `pattern`, `min`, `max`, and `step`, before it sends a value, and shows a translated message next to the field. The rules have their HTML meaning: a `pattern` must match the whole value, and text rules do not apply to an empty field that is not `required`. A number field no longer sends an empty value as 0, and text that is not a number is not sent.
