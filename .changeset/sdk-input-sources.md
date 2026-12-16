---
"@edenapp/sdk": minor
---

Apps with the `input/source` permission can register external input sources, such as an operator panel, with `input.registerSource()` and report key presses and releases with `input.report()`. Users bind the keys of a source to global actions like keyboard keys. A source goes offline when its app stops, and its bindings stay. Apps with `shortcut/read` list the sources and their keys with `shortcut.sources()`, and `shortcut.list()` marks bindings to an offline source. A press of a key with no binding shows a short notice that names the key.
