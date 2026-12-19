# Global shortcuts

[Handbook](README.md) · Audience: SDK and app contributors

Global shortcuts let a user run an app action from a key, wherever focus is.
The model follows KDE's global accelerators: apps declare actions,
and the machine binds triggers to them.
Shortcuts inside one app are not part of this system.
An app keeps its own DOM key handlers for them.

The manifest declaration, shell actions, `action/list`, action handlers and delivery, bindings, the `shortcut/*` commands, the keyboard, external input sources, and the Settings panel are available now.
The [planned steps](#planned-steps) list decided work that is not built yet.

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
Shell actions use the reserved owner `eden`, so no app can have the ID `eden`. The ID `keyboard` is reserved for the keyboard source.
Every app action comes from a manifest. There are no runtime-only actions.

## Shell actions

Eden declares one shell action for each app that the launcher lists:

| Action | Label | Effect |
| --- | --- | --- |
| `eden/open/<appId>` | The app's name | Starts the app. When the app runs, Eden shows and focuses its newest view. |

The list does not depend on the current user, because bindings are per machine.
When the user cannot open the app, or the app cannot start, Eden shows a warning toast.
Shell actions have no default keys.
An app joins or leaves the list when it is installed or uninstalled.

## List actions

`action/list` needs the `action/read` permission.
It returns the actions of every installed app and the shell actions, ordered by owner ID and then by declaration order.
Each entry has the full `id`, an `owner` with `appId`, `name`, and `icon`,
the `label`, `description`, `icon` as a data URL, `available`, and the `reason` of an unavailable action.
An icon that does not resolve inside the package is left out.
A shell action has the owner name `Eden` and the icon of the app that it opens.

## Handle actions

An app handles its own actions while it runs, from its frontend or its backend.
Use the manifest action ID, not the full ID:

```ts
import { action } from "@edenapp/client";

const stop = await action.handle("toggle-graphics", {
  pressed: () => toggleGraphics(),
  released: () => {},
});
await action.setAvailability("toggle-graphics", false, {
  reason: "No program is loaded",
});
```

In Solid apps, `useAction(id, handlers, { available, reason })` from `@edenapp/solid-kit`
does the same and stops when its owner is cleaned up.

| Command or event | Effect |
| --- | --- |
| `action/register` | Sends presses of the action to the app. `action.handle` calls it after it subscribes. |
| `action/unregister` | Ends one registration. The presses stop when the last registration of the action ends, so a frontend and a backend can handle the same action. |
| `action/set-availability` | Sets `available` and an optional `reason`. An action is available until its app says otherwise. |
| `action/pressed`, `action/released` | Tell the owner `{ id }`. Only the app that registered receives them. |

An app can register only the actions that its manifest declares.
Eden clears the handlers and availability of an app when the app stops, as it does for tray items.

When a trigger runs an action, Eden sends the press to the owner.
The app does the work and shows its own errors. Eden never learns the outcome.
Actions run for the user of the current session. With no session, Eden logs the input and drops it.
Each delivered press gets one release. Eden drops the release of a press that it did not deliver.

When the owner is not running, `whenStopped` decides:
with `"launch"`, Eden starts the app and sends the press when the handler registers, within 10 seconds;
with `"fail"`, Eden does not deliver the press.

Eden shows a warning toast when an action does not run because:

- the owner set it unavailable, with the owner's reason;
- the owner is not running and `whenStopped` is `"fail"`;
- the user cannot open the owner;
- the owner could not start;
- the owner runs but has no handler for the action;
- no installed app declares the action.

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
An [external source](#external-input-sources) has the ID `<appId>/<id>`. Its keys are opaque to Eden.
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

A binding has `offline: true` when its external source is not online.

These commands need `shortcut/manage`:

| Command | Effect |
| --- | --- |
| `shortcut/set` | Binds `trigger` to `actionId`. If the trigger runs another action, the result is `{ status: "conflict", actionId }`, unless `replace` is `true`. |
| `shortcut/clear` | Unbinds `trigger`, including a default. Returns `{ cleared: false }` when nothing was bound. |
| `shortcut/reset` | Removes the override of `trigger`, so its default applies again. |
| `shortcut/capture` | Sends the next press of a valid trigger, from any source, to the calling view as `shortcut/captured`, in place of its action. Returns `{ captureId }`. A new capture replaces the old one. |
| `shortcut/cancel-capture` | Stops the caller's capture. Returns `{ cancelled: false }` when it had none. |

Eden refuses a malformed trigger, a reserved keyboard key, and an action that no installed app declares.
`shortcut/changed` tells apps with `shortcut/read` that bindings or sources changed. Call `shortcut/list` and `shortcut/sources` again.

A capture takes one press. Reserved and malformed keyboard keys are not triggers, so they still go to the focused app.
A capture holds only while the calling view is shown and has keyboard focus, so it never takes a press meant for an action in another app.
`shortcut/captured` ends each capture and carries its `captureId`:

| Payload | Meaning |
| --- | --- |
| `{ captureId, trigger }` | The capture took this press. |
| `{ captureId, cancelled: true, reason }` | The capture ended without a press. `reason` is `"replaced"` (another capture started), `"focus-lost"`, `"hidden"` (Eden saw a press while the view was hidden, and the press ran its action), or `"closed"`. |

`shortcut/cancel-capture` and the end of the caller's runtime context end the capture with no event.
Only the capturing app receives `shortcut/captured`.

## Settings

The Shortcuts panel in Eden Settings is the editor of bindings. It needs the `preset/shortcut/manage` grant.
It lists the actions by owner, with the keys that run each one. Shell actions are listed as **Open apps**.
A key of an external source shows the source's icon, and a key of an offline source is marked offline.
The filter field finds actions by name or by bound key.
Select an action to edit its keys.
In the editor, **Add shortcut** captures the next key or panel button press and binds it.
When Eden ends the capture first, the panel says why.
When the trigger runs another action, the panel asks before it replaces that binding.
The panel can also unbind a default, remove an override, and restore a default.

## Keyboard input

The keyboard source sees the keys of the shell and of every app view, before the page does.
Eden keeps a key from the page only when the key runs an action. Other keys go to the focused app,
so an app's own shortcuts keep working for every key that has no global binding.
Reserved keys never run an action, so they always reach the app.

Eden names a key by its physical position, so the keyboard layout does not change the name:
`Shift+1` stays `Shift+1`.
The release of a key goes to the action that its press ran, also when the user lets go of a modifier first.
Eden ignores keyboard auto-repeat.
When Eden loses keyboard focus, or the view that took a held key closes, it releases the held keys.
While no user is signed in, every key goes to the page.

## External input sources

An app with the `input/source` permission can feed keys from a device, such as an operator panel, into the bindings.
Eden knows only the IDs and labels that the app gives. It does not know the device.

`input/register-source` takes `{ id, label, keys }` and returns `{ source }`, the full source ID `<appId>/<id>`.
The source `id` uses the characters of an action ID.
The full source ID `<appId>/<id>` is at most 64 characters, like every trigger source. Eden refuses a longer one.
Eden also refuses an app whose ID cannot be a source ID segment.
Each key has:

| Field | Rule |
| --- | --- |
| `id` | Required. Unique in the source, at most 64 characters, with no space at the start or end. It is the trigger `key`. |
| `label` | Required. The name that the user sees, at most 120 characters. |
| `iconPath` | Optional. SVG path data in a 24 × 24 box, at most 4096 characters. It starts with a move command and has no markup. |
| `rect` | Optional. `{ x, y, w, h }`, the place of the key on the device in key units. `w` and `h` are more than 0. |

A source can have at most 512 keys. Registering the same `id` again replaces the full key set.
The app's runtime context must exist, so an app can register while it starts.

`input/report` takes `{ source, key, edge }`, where `edge` is `"press"` or `"release"`.
Eden accepts it only from the app that registered the source, only while the source is online, and only for a registered key.
When the key has no binding, Eden shows an info toast that names the source and the key.
It shows this toast at most once in 10 seconds for each key.

When the app's runtime context ends, the source goes offline and Eden releases its held keys.
Its bindings stay. The source comes online again when the app registers it again.

`shortcut/sources` needs `shortcut/read`. It returns each source that registered since Eden started, ordered by ID,
with `id`, `appId`, `label`, `keys`, and `online`.

## Release pairing

Each press gets exactly one release, sent to the same action, even when the binding changes while the key is down.
Eden makes a release when a source registers again or unregisters,
and when a second press arrives for a key that is already down.

## Planned steps

| Step | Adds | Needs |
| --- | --- | --- |
| E1 | Manifest `actions`, validation, `action/list` (available) | — |
| E2 | Handler registration, availability, press and release delivery, toasts, client API, Solid Kit `useAction` (available) | E1 |
| E3 | Shell actions: `eden/open/<appId>` for launcher apps (available). The app switcher actions `eden/app.next` and `eden/app.previous` are deferred. | E2 |
| E4 | Binding storage and resolver, release pairing, conflicts, `shortcut/list`, `set`, `clear`, `reset`, and `changed` (available) | E1 |
| E5 | Built-in keyboard source (available) | E4 |
| E6 | External input sources through `input/register-source` and `input/report` (available) | E4 |
| E7 | Settings Shortcuts panel with press-to-bind capture (available) | E4 |
| E8 | `settings/open-panel` deep link | — |
| E9 | Drawn key layout from source key rectangles in the panel | E7, E6 |

E3 and E4 can run in parallel, as can E5 and E6. E8 can land at any time.
