---
"@edenapp/sdk": minor
"@edenapp/genesis": minor
---

Eden binds keys and other triggers to global actions per machine. A bound keyboard key runs its action wherever focus is in Eden, and every other key still goes to the focused app. Manifest `defaultKeys` apply unless the machine overrides them, and when two apps default to the same key, the app installed first keeps it. Apps with `shortcut/read` list the effective bindings with `shortcut.list()`, and apps with `shortcut/manage` change them with `shortcut.set()`, `clear()`, and `reset()`. Genesis checks default keys against the canonical key syntax and the reserved keys, and consumers can reserve more keys with `shortcuts.reservedKeys`. Users edit the bindings in the new Shortcuts panel of Eden Settings, which binds the next key or panel button press and asks before it replaces a binding. Apps with `shortcut/manage` capture a press with `shortcut.capture()`.
