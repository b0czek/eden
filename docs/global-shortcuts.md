# Global shortcuts

[Handbook](README.md) · Audience: SDK and app contributors

Global shortcuts let a user run an app action from a key, wherever focus is.
The model follows KDE's global accelerators: apps declare actions,
and the machine binds triggers to them.
Shortcuts inside one app are not part of this system.
An app keeps its own DOM key handlers for them.

The manifest declaration, `action/list`, bindings, and the `shortcut/*` commands are available now.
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
| `defaultKeys` | Optional. Keyboard keys in the [key syntax](#keyboard-keys). Reserved keys are refused. |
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

## Keyboard keys

A keyboard key is zero or more modifiers, then one key name, joined with `+`.
The canonical order of modifiers is `Ctrl`, `Alt`, `Shift`, `Meta`, as in `Ctrl+Shift+R`.
Key names are `A`–`Z`, `0`–`9`, `F1`–`F24`, the punctuation keys `` - = [ ] \ ; ' , . / ` ``,
and `Space`, `Tab`, `Enter`, `Escape`, `Backspace`, `Delete`, `Insert`, `Home`, `End`,
`PageUp`, `PageDown`, `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `Pause`, `PrintScreen`, and `ContextMenu`.
Eden reads names and modifiers without regard to case and accepts common aliases, such as `Esc` and `Cmd`.
It stores and reports the canonical form.

These keys are reserved. They cannot be defaults or overrides:

- Printable keys and `Space`, alone or with `Shift`.
- `Tab`, `Enter`, `Escape`, and the arrows, alone or with `Shift`.
- `Ctrl` or `Meta` with `C`, `X`, `V`, `Z`, `Y`, or `Shift+Z`; `Ctrl+Insert`, `Shift+Insert`, and `Shift+Delete`.
- `Ctrl+Shift+D`.
- The keys in the consumer's `shortcuts.reservedKeys` config.

Genesis refuses a manifest default that is not a valid key or uses one of Eden's reserved keys.
A default in the consumer's list does not apply, and the list reports it as `reserved`.

## Bindings

A trigger is `{ source, key }`: one key from one input source.
The built-in keyboard source is `keyboard`. Its keys use the [key syntax](#keyboard-keys).
Keys of other sources are opaque to Eden.
Bindings are global and per machine.
Eden stores only overrides, as `trigger → actionId | null`, over manifest `defaultKeys`.
`null` removes a default.
One trigger runs one action. One action can have several triggers.
When two apps default to the same key, the app installed first keeps it, also after a restart.
The other app's default stays unbound until the first app stops declaring it.

`shortcut/list` needs `shortcut/read`. It returns one entry for each action, in `action/list` order:

| Field | Meaning |
| --- | --- |
| `actionId` | The full action ID. |
| `bindings` | Each trigger that runs the action, with `origin` `"default"` or `"override"`. |
| `lostDefaults` | Each default key that does not run the action, with `reason` `"taken"`, `"overridden"`, or `"reserved"`, and `boundTo` when another action has it. |
| `broken` | `true` when an override names an action that no installed app declares. Broken entries come last. |

These commands need `shortcut/manage`:

| Command | Effect |
| --- | --- |
| `shortcut/set` | Binds `trigger` to `actionId`. If the trigger runs another action, the result is `{ status: "conflict", actionId }`, unless `replace` is `true`. |
| `shortcut/clear` | Unbinds `trigger`, including a default. Returns `{ cleared: false }` when nothing was bound. |
| `shortcut/reset` | Removes the override of `trigger`, so its default applies again. |

Eden refuses a malformed trigger, a reserved keyboard key, and an action that no installed app declares.
`shortcut/changed` tells apps with `shortcut/read` that bindings changed. Call `shortcut/list` again.

## Release pairing

Each press gets exactly one release, sent to the same action, even when the binding changes while the key is down.
Eden makes a release when a source registers again or unregisters,
and when a second press arrives for a key that is already down.

## Planned behavior

**Delivery.** The owner registers a handler for each action and can set its availability with a reason.
Eden clears both when the owner's runtime context ends, as it does for tray items.
Eden sends `action/pressed` and `action/released` to the owner, frontend or backend.
The app does the work and shows its own errors. Eden never learns the outcome.
With `whenStopped: "launch"`, Eden starts the app and delivers the press after the handler registers.
With no session, Eden logs the input and drops it.

**Keyboard input.** Eden consumes only keys that have a binding. Other keys go to the focused app.
Eden makes a release when it loses keyboard focus, and it ignores keyboard auto-repeat.

**Failures.** Eden shows a toast for what it can see:
an unbound external key, an unavailable action, a stopped app with `whenStopped: "fail"`,
a denied launch, a running owner with no handler, and an action of an uninstalled app.

## Planned steps

| Step | Adds | Needs |
| --- | --- | --- |
| E1 | Manifest `actions`, validation, `action/list` (available) | — |
| E2 | Handler registration, availability, press and release delivery, toasts, client API, Solid Kit `useAction` | E1 |
| E3 | Shell actions: `eden/open/<appId>` for launcher apps, `eden/app.next` and `eden/app.previous` in most-recently-used order | E2 |
| E4 | Binding storage and resolver, release pairing, conflicts, `shortcut/list`, `set`, `clear`, `reset`, and `changed` (available) | E1 |
| E5 | Built-in keyboard source | E4 |
| E6 | External input sources through `input/registerSource` and `input/report` | E4 |
| E7 | Settings Shortcuts panel with press-to-bind capture | E4 |
| E8 | `settings/open-panel` deep link | — |
| E9 | Drawn key layout from source key rectangles in the panel | E7, E6 |

E3 and E4 can run in parallel, as can E5 and E6. E8 can land at any time.
