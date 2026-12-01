# Add settings

[Handbook](README.md) · Related: [Users and grants](users.md), [Host API](main-process-api.md)

Use manifest settings for an app's saved preferences.
Use a host panel when controls depend on main-process resources or host actions.
Both appear in the built-in Settings app.

## App manifest settings

Add a `settings` array and `settings/rw` permission to the app manifest:

```json
{
  "permissions": ["settings/rw"],
  "settings": [{
    "id": "general",
    "name": { "en": "General", "pl": "Ogólne" },
    "settings": [{
      "key": "enabled",
      "label": { "en": "Enabled", "pl": "Włączone" },
      "type": "toggle",
      "defaultValue": "false"
    }]
  }]
}
```

Eden creates the panel `app.<appId>` from these declarations.
The active user needs `settings/<appId>/<setting.grant-or-key>` to see a field.
If `grant` is absent, Eden uses the setting key.

Read and change values from app code:

```ts
import { settings } from "@edenapp/client";

const { value } = await settings.get("enabled");
const enabled = value === "true";
await settings.set("enabled", "true");
await settings.reset("enabled");
```

Values are strings, including booleans and numbers.
`getAll()` returns the app's settings. Subscribe to `settings/changed` for updates.
Commands use the calling app's namespace.
A setting can declare `sharedWith` app IDs for read access through `settings.get(key, { appId })`.

Supported field types are `text`, `number`, `checkbox`, `radio`, `select`,
`toggle`, `textarea`, `color`, and `range`.
Select and radio fields declare `options` with stored values and display labels.
See [setting types](../packages/types/AppManifest.d.ts) for ranges, defaults, and sharing fields.

## Host-registered panels

Register a panel from the Electron main process.
You can register before `whenReady()` or later while Eden is running.
The loader and action handlers return Effects.
Install Effect as a direct dependency as described in the [host guide](main-process-api.md#execute-host-work).

This example keeps a toggle in memory for the current runtime:

```ts
import { createEden } from "@edenapp/sdk";
import * as Effect from "effect/Effect";

const eden = createEden();
let enabled = false;

const registration = eden.settings.registerPanel(
  {
    id: "acme.network",
    title: { en: "Network", pl: "Sieć" },
    grant: "settings-panels/acme.network",
    actions: [{
      id: "set-enabled",
      value: { type: "boolean", required: true },
    }],
  },
  {
    load: () => Effect.sync(() => ({
      sections: [{
        id: "connection",
        nodes: [{
          kind: "toggle",
          id: "enabled",
          label: "Enabled",
          value: enabled,
          action: { actionId: "set-enabled" },
        }],
      }],
    })),
    actions: {
      "set-enabled": ({ value }) => Effect.sync(() => {
        enabled = value as boolean;
      }),
    },
  },
);
```

For a real device, replace the in-memory read and write with your host adapter's Effects.
Keep callbacks and host resources in the main process.
Return only public display data from the loader.

The loader and action handlers receive a context with `panelId`, `sessionId`, and the session `user`.
Call `context.hasGrant(grant)` to check a grant for that user.
It uses the same rules as panel and action access, including [vendor access](users.md#choose-roles-and-grants).

Each load returns the complete current view.
Sections contain status rows, toggles, buttons, inputs, dialogs, or collections.
Omit a node when it should be hidden. Use `disabled` when it should remain visible but unavailable.
Resolve select/radio options in the returned view.

Settings shows each text of a node one time:

| Node | Text placement |
| --- | --- |
| Status | `label`, `description`, and `detail` at the start; `value` and `badge` at the end |
| Toggle | `label` and `description` next to the toggle; `label` names the toggle and `description` is linked to it |
| Input | `label` and `description` next to the control; `label` names the control (for a radio input, the group) |
| Button | `label` on the button; `description` next to the button and linked to it |
| Dialog | `label` and `description` next to the button, linked to it; `buttonLabel` on the button |
| Collection | `label` and `description` above the items; each item's text next to its row nodes |
| Radio option | `label` and `description` in the option; `description` is linked to the option |

A select list shows only option labels. Use a radio input for options that need a description.

## Refresh and release a panel

Call `registration.invalidate()` after a host change outside a panel action.
Settings reloads the selected panel without reloading the panel catalog.
Use stable IDs so controls and compatible dialog drafts survive refreshes.
Changing a node's kind resets its local component state.

`setVisible(false)` hides a panel and blocks loading and actions.
Its grants remain in the administrative grant catalog.
`unregister()` releases the registration.
Eden disposal also releases registrations.

IDs must be unique within their container: sections within a view, sibling nodes,
items within a collection, and row nodes within an item.

## Bind an action to a resource

Declare accepted parameters and values separately:

```ts
{
  id: "rename-device",
  params: {
    type: "object",
    required: true,
    properties: { deviceId: { type: "string", required: true } },
    additionalProperties: false,
  },
  value: { type: "string", required: true },
}
```

A node binds that action to a resource:

```ts
{
  kind: "input",
  id: "name",
  input: "text",
  label: "Name",
  value: device.name,
  action: { actionId: "rename-device", params: { deviceId: device.id } },
}
```

Buttons submit `params`. Toggles and inputs submit `params` and `value`.
Dialogs submit `params` and `fields`.
An omitted channel schema forbids that channel in the invocation.
Eden validates both bindings and submitted data.

Parameters are visible to the client and can be changed there.
Recheck resource access and current resource state in the action handler before mutation.
A resource can disappear after the panel loads.

An action can require its own `grant`.
Supply a stable action `label` when declaring that grant.
Unauthorized host action nodes remain visible but disabled.
Unauthorized manifest settings are omitted.

## Show a collection

Resolve row content and operations in the loader:

```ts
{
  kind: "collection",
  id: "devices",
  label: "Devices",
  items: devices.map((device) => ({
    id: device.id,
    title: device.name,
    badge: { label: device.online ? "Online" : "Offline" },
    nodes: [{
      kind: "button",
      id: "remove",
      label: "Remove",
      disabled: !device.removable,
      action: { actionId: "remove-device", params: { deviceId: device.id } },
    }],
  })),
}
```

Rows support status, button, toggle, and dialog nodes.
Use dialogs for row editing.

## Use dialogs and password fields

Resolve initial values and current select/radio options in the loader.
Compatible non-secret drafts survive refreshes.
Removed fields and changed input kinds reset their drafts.

Password fields belong in dialogs and cannot have a provider-supplied initial value.
Settings clears password drafts after submission attempts, close, replacement, and unmount.
Never return passwords in a panel snapshot.

## Check entered values

Give an input node or a dialog field `validation` rules.
Settings checks them before it sends a value and shows a message next to the field.
The rules have the meaning of the HTML attributes with the same names:

| Rule | A value is accepted when |
| --- | --- |
| `required` | It is not empty. An empty text is not a value. |
| `minLength`, `maxLength` | Its text length is in the limits. |
| `pattern` | The regular expression matches the whole text. Settings compiles it with the `v` flag and ignores a pattern that does not compile. |
| `min`, `max` | The number is in the limits. |
| `step` | The number is a multiple of `step` above `min`, or above 0 without `min`. |

An empty text field that is not `required` is accepted without other checks.
A number field never sends an empty value as 0 or `null`:

- Text that is not a number shows "Enter a number." and is not sent.
- An empty `required` field shows the required message.
- An empty optional input node shows the panel's value again.
- An empty optional dialog field is not included in `fields`.

A rejected value stays in the field so the operator can correct it.

Action input schemas are a separate check that Eden does before it calls your handler.
Their rules keep their own meaning:
a `pattern` must match part of the text, so use `^` and `$` to match all of it,
and `required` accepts any value that is present, including an empty text.
Use both: view rules give the operator early feedback, and action schemas protect the handler.

## Group panels

Register a parent before its children. Set each child's `parentId` to the parent registration's `panelId`.
Root panels appear in the sidebar; children appear within their parent.

```ts
const parent = eden.settings.registerPanel(
  { id: "acme.device", title: "Device" },
  { load: () => Effect.succeed({ sections: [] }) },
);
```

A child registration can then use `parentId: parent.panelId`.
The active user needs access to the selected panel and all ancestors.
Omitting `grant` adds no extra check: an unguarded root is public,
and an unguarded child still requires access to its ancestors.
An empty parent stays visible even when no child is accessible.

Unregister children before their parent.
Public registration cleanup does not cascade to descendants.
See the [host Settings contracts](../packages/sdk/src/api/settings.ts) and
[panel view types](../packages/types/SettingsPanel.d.ts) for complete schemas.
