# Global shortcuts

[Handbook](README.md) · Audience: SDK and app contributors

Global shortcuts let a user run an app action from a key, wherever focus is.
The model follows KDE's global accelerators: apps declare actions,
and the machine binds triggers to them.
Shortcuts inside one app are not part of this system.
An app keeps its own DOM key handlers for them.

Only the manifest declaration and `action/list` are available now.
The sections marked **Planned** describe decided behavior that is not built yet.

## Declare actions

An app declares its actions in `manifest.json`:

```json
"actions": [{
  "id": "toggle-graphics",
  "label": { "en": "Toggle graphics", "pl": "Przełącz grafikę" },
  "description": "Show or hide the graphics view",
  "icon": "icons/graphics.svg",
  "defaultKeys": ["Ctrl+G"],
  "whenStopped": "fail"
}]
```

| Field | Rule |
| --- | --- |
| `id` | Required. Unique in the app. Lowercase letters, numbers, dots, and hyphens, at most 64 characters. |
| `label` | Required. A non-empty string or locale map, like other manifest text. |
| `description` | Optional. A non-empty string or locale map. |
| `icon` | Optional. A path inside the package, resolved like the app icon. |
| `defaultKeys` | Optional. Non-empty strings. Eden checks the key syntax when bindings arrive. |
| `whenStopped` | Optional. `"launch"` or `"fail"` (default). |

The full action ID is `<appId>/<id>`.
Shell actions use the reserved owner `eden`, so no app can have the ID `eden`.
Every action comes from a manifest. There are no runtime-only actions.

## List actions

`action/list` needs the `action/read` permission.
It returns the actions of every installed app, ordered by app ID and then by manifest order.
Each entry has the full `id`, an `owner` with `appId`, `name`, and `icon`,
the `label`, `description`, `icon` as a data URL, and `available`.
An icon that does not resolve inside the package is left out.
`available` is always `true` until handlers arrive.

## Planned behavior

**Delivery.** The owner registers a handler for each action and can set its availability with a reason.
Eden clears both when the owner's runtime context ends, as it does for tray items.
Eden sends `action/pressed` and `action/released` to the owner, frontend or backend.
The app does the work and shows its own errors. Eden never learns the outcome.
With `whenStopped: "launch"`, Eden starts the app and delivers the press after the handler registers.
With no session, Eden logs the input and drops it.

**Triggers and bindings.** A trigger is `{ source, key }`: one key from one source.
The keyboard source reports a combination as one canonical key, such as `Ctrl+R`.
Bindings are per machine and global.
Eden stores only overrides, as `trigger → actionId | null`, over manifest `defaultKeys`.
`null` removes a default.
One trigger runs one action. One action can have several triggers.
When two manifests default to the same key, the first installed app keeps it.
Bare printable keys, Tab, Enter, Esc, arrows, clipboard and undo combinations,
Ctrl+Shift+D, and a consumer list are reserved.
They cannot be defaults or overrides.
Eden consumes only keys that have a binding. Other keys go to the focused app.

**Release pairing.** Each delivered press gets exactly one release, sent to the same action.
Eden makes a release when a source stops, when Eden loses keyboard focus,
or when a second press arrives for a key that is already down.
Eden ignores keyboard auto-repeat.

**Failures.** Eden shows a toast for what it can see:
an unbound external key, an unavailable action, a stopped app with `whenStopped: "fail"`,
a denied launch, a running owner with no handler, and an action of an uninstalled app.

## Planned steps

| Step | Adds | Needs |
| --- | --- | --- |
| E1 | Manifest `actions`, validation, `action/list` (available) | — |
| E2 | Handler registration, availability, press and release delivery, toasts, client API, Solid Kit `useAction` | E1 |
| E3 | Shell actions: `eden/open/<appId>` for launcher apps, `eden/app.next` and `eden/app.previous` in most-recently-used order | E2 |
| E4 | Binding storage and resolver, release pairing, conflicts, `shortcut/list`, `set`, `clear`, `reset`, and `changed` | E1 |
| E5 | Built-in keyboard source with canonical key syntax | E4 |
| E6 | External input sources through `input/registerSource` and `input/report` | E4 |
| E7 | Settings Shortcuts panel with press-to-bind capture | E4 |
| E8 | `settings/open-panel` deep link | — |
| E9 | Drawn key layout from source key rectangles in the panel | E7, E6 |

E3 and E4 can run in parallel, as can E5 and E6. E8 can land at any time.
