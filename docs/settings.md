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
Add `disabledReason` to tell the operator why, as described in [Explain disabled controls](#explain-disabled-controls).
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

Settings shows panel, section, and node text, including descriptions and details, at the base font size or larger.

## Show a banner

Set `banner` in the panel definition to show an image, such as a product logo, above the panel title:

```ts
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 32">…</svg>`;

eden.settings.registerPanel(
  {
    id: "acme.updates",
    title: { en: "Updates", pl: "Aktualizacje" },
    banner: {
      src: `data:image/svg+xml,${encodeURIComponent(logo)}`,
      alt: "Acme",
    },
  },
  provider,
);
```

- `src` must be a `data:` URL of a PNG, JPEG, GIF, WebP, or SVG image.
  Eden rejects the registration for other URLs, so the panel never loads an image from the network or the file system.
- Settings shows the image at a fixed height and keeps its aspect ratio.
- `alt` names the image for screen readers. It is localized text like the title.

## Show a long technical value

Set `format: "code"` on a status row to show a fingerprint, hash, or path:

```ts
{ kind: "status", id: "host-key", label: "Host key", value: hostKey, format: "code" }
```

Settings applies these rules to a code value:

- It uses a monospace font, at the base font size or larger.
- It wraps at any character, because these values often have no spaces.
- If it needs more than three lines at the current width, Settings shows three lines and a "Show full value" button.
  The button expands the value and then changes to "Show less".
- The button shows only when the value needs more than three lines.
  Settings checks again when the value or the available width changes.
  If the button goes while it has focus, focus moves to the value.

The panel does not need an action only to show a long value.
The default format, `text`, shows the value as plain text.

## Show progress

A status row can show work in progress:

```ts
{
  kind: "status",
  id: "update",
  label: "Downloading update",
  progress: { completed: 42, total: 100 }, // or "indeterminate"
}
```

| Progress | Settings shows |
| --- | --- |
| `{ completed, total }` | A bar filled to `completed / total`. Assistive technology reads the row label and the amount. |
| `"indeterminate"` | A short bar that moves across the track, without an amount. With reduced motion, a full dimmed bar that does not move. It never looks finished. |

The bar uses the row width that the row's value and badge leave, and at least half of the row.
A long value, such as a code value, wraps in the other half.

`total` must be greater than 0, and `completed` must be from 0 to `total`.
Eden rejects a view with other values.

Progress updates arrive as all panel state does: call `registration.invalidate()`, and Settings loads the view again.
Invalidate when the work changes phase or advances by a few percent, not for each unit.
Keep `load` cheap, because each invalidation runs it.
Remove `progress`, or the row, when the work ends.

## Refresh and release a panel

Call `registration.invalidate()` after a host change outside a panel action.
Settings reloads the selected panel without reloading the panel catalog.
Use stable IDs so controls and compatible dialog drafts survive refreshes.
Changing a node's kind resets its local component state.

Settings limits the panel and catalog reads that refreshes and actions cause:

- Only one read of each panel and one read of the catalog run at a time.
- Requests made during a read share one next read.
  That read starts after the current read ends,
  so a read requested after an action or invalidation shows the state after it.
- A failed read does not stop the next read.
- A slow read of one panel does not delay reads of other panels.
  Settings shows only the selected panel's loading state and read results.

An action belongs to the panel that started it.
Its control stays busy until the action ends and Settings reads the panel again,
also when the operator opens another panel and returns.
Other panels do not show the action as busy.

A failed action shows a notice on its own panel:

- The notice belongs to the visit of the panel in which the action ended.
  Opening another panel ends the visit and its notices.
- If the action ends while the operator views another panel,
  the notice appears once, on the next visit of the action's panel.
- The notice stays until the same control runs its action again or the visit ends.
  Other actions do not clear it.

The notice says "Operation failed".
To tell the operator why, fail the action handler with a `SettingsPanelActionFailure`:

```ts
import { SettingsPanelActionFailure } from "@edenapp/sdk";

const offline = new SettingsPanelActionFailure({
  message: { en: "The controller did not answer.", pl: "Sterownik nie odpowiedział." },
  detail: { en: "Check its network cable.", pl: "Sprawdź jego kabel sieciowy." },
});

actions: {
  restart: () => Effect.tryPromise({
    try: () => controller.restart(),
    catch: () => offline,
  }),
},
```

In `Effect.gen`, use `return yield* offline`.
The failure must be in the Effect error channel: use `Effect.fail`, `yield*`, or the `catch` of `Effect.tryPromise`.
A thrown failure is a defect, and Settings shows the generic text.

The notice is for an action that Eden or the handler refused, or that failed while it ran.
A job that fails after its action returned shows its failure itself, as described in [Run long work as a job](#run-long-work-as-a-job).

Settings applies these rules:

- The notice shows `message` in the operator's language, and `detail`, when present, under it.
  The action response carries them in `error.message` and `error.detail`.
- Any other failure shows only "Operation failed".
  Settings never shows the message of another error,
  because it can contain paths or internal details and is not localized.

`setVisible(false)` hides a panel and blocks loading and actions.
Its grants remain in the administrative grant catalog.
`unregister()` releases the registration.
Eden disposal also releases registrations.

IDs must be unique within their container: sections within a view, sibling nodes,
items within a collection, and row nodes within an item.

## Run long work as a job

An action handler accepts or refuses the request promptly.
It must finish well within 10 seconds: Eden interrupts an app command that runs longer, and Settings reports the action as failed.

Work that takes longer is a job that the provider owns:

- Start the job in the provider's own scope, for example with `eden.runFork(work)`, and return at once.
  Disposing Eden interrupts it. Interrupt it yourself before you call `unregister()`,
  because `registration.invalidate()` throws after that.
- Show the job's state in `load`: status rows, `progress`, and `disabledReason` on controls that cannot run now.
- Call `registration.invalidate()` when the job changes, as described in [Show progress](#show-progress).
- Refuse a second start while the job runs.
- Offer cancel as another button action.
- Show a failure of the job as a status row. The Settings failure notice is only for the action.

This example downloads an update with a host adapter, `updater.download(onProgress)`:

```ts
import type { SettingsPanelNode } from "@edenapp/types";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

let running = false;
let job: Fiber.Fiber<void, unknown> | undefined;
let percent = 0;
let failed = false;

const reportProgress = (next: number) => {
  if (next - percent < 5) return; // invalidate every 5 %, not for each chunk
  percent = next;
  registration.invalidate();
};

const registration = eden.settings.registerPanel(definition, {
  load: () => Effect.sync(() => {
    const nodes: SettingsPanelNode[] = [];
    if (running) {
      nodes.push({ kind: "status", id: "progress", label: "Downloading update",
        progress: { completed: percent, total: 100 } });
      nodes.push({ kind: "button", id: "cancel", label: "Cancel", action: { actionId: "cancel" } });
    } else {
      nodes.push({ kind: "button", id: "download", label: "Download", action: { actionId: "download" } });
    }
    if (failed) nodes.push({ kind: "status", id: "failed", label: "The download failed" });
    return { sections: [{ id: "update", nodes }] };
  }),
  actions: {
    download: () => Effect.suspend(() => {
      if (running) return Effect.fail(new Error("A download is already running."));
      running = true;
      percent = 0;
      failed = false;
      job = eden.runFork(updater.download(reportProgress).pipe(
        Effect.catch(() => Effect.sync(() => { failed = true; })),
        Effect.ensuring(Effect.sync(() => { running = false; })),
        Effect.andThen(Effect.sync(() => registration.invalidate())),
      ));
      return Effect.void;
    }),
    cancel: () => (running && job ? Fiber.interrupt(job) : Effect.void),
  },
});
```

Settings reads the panel again after each action, so `download` and `cancel` need no `invalidate()`.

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
Unauthorized host action nodes remain visible but disabled, with Eden's standard reason.
Unauthorized manifest settings are omitted.

## Ask before an action runs

Add `confirmation` to a button to make the operator confirm its action:

```ts
{
  kind: "button",
  id: "remove",
  label: { en: "Remove", pl: "Usuń" },
  tone: "danger",
  confirmation: { en: "Remove this device?", pl: "Usunąć to urządzenie?" },
  action: { actionId: "remove-device", params: { deviceId: device.id } },
}
```

Settings applies these rules:

- Settings asks the question in a dialog in the app.
  The button's label is the dialog's title and the label of its confirm button.
  A `danger` button gets a danger confirm button.
- The action runs only after the operator confirms.
  When the operator cancels, nothing runs.
- The action runs with the binding that the button had when the operator tapped it,
  also when a refresh changes the binding while the dialog is open.
- When the button goes away while the dialog is open, for example because a refresh
  removes it or the panel fails to load, the dialog closes and the action does not run.
- One tap asks one time.

## Ask for a file

Add `file` to an action to make the operator pick a file for it, and bind the action to a button:

```ts
// Definition
{
  id: "install-from-file",
  label: { en: "Install from file", pl: "Zainstaluj z pliku" },
  file: { extensions: ["mender"] },
}

// Handler: accept the file, then copy it in a job that the provider owns.
"install-from-file": ({ file }) =>
  Effect.sync(() => {
    updates.startJob(file!.withPath((realPath) => copyUpdate(realPath)));
  }),
```

Settings and Eden apply these rules:

- When the operator taps the button, Settings opens the file picker with the action's `label` as its title and filter name.
  When the operator cancels, Settings does not call the action and keeps the control's earlier notice.
  When the picker cannot open, Settings shows the control's usual failure notice.
- If the button is gone or disabled when the operator picks the file, for example because a refresh
  disabled it after a job started, the action does not run.
- Settings sends the picked location as the action's `file`.
  An action with `file` requires it, and other actions do not accept it.
- Settings has no filesystem permission. Through a file action, it makes the main process read
  any file that the session user can reach. A client can send any such location, not only a picked one.
- Eden resolves the location as the session user and follows symbolic links.
  The real path must be inside the part of the volume that the user can read, and it must be a regular file.
  With `extensions`, its name must end with one of them, in any letter case.
  For another location, the action does not run, the response has the code `validation`, and Settings says that the file cannot be used.
- `extensions` filters by name, not by content. Check the content in the provider, for example a Mender signature.
- The handler gets `file.location` and `file.withPath(use)`. Eden checks the file again and runs `use` with its real path.
  The path is valid only inside `use`.
- The file's volume stays mounted until the Effect that `withPath` returns ends,
  also when it fails or is interrupted. A volume eject waits for it.
- `withPath` can outlive the handler, so the provider can do long work in its own job.
  When the registration is released (`unregister()`, removal of the panel, or Eden disposal),
  Eden interrupts `use` where it still runs, but not the fiber that called `withPath`.
  Each lease ends after its interruption has finished, and `withPath` fails with `SettingsPanelFileReleased`,
  so a job can still record that it failed. Eden disposal does this before it stops its services.

An action with `file` requires `label` and accepts `params`, but not `value` or `fields`.

## Explain disabled controls

Button, toggle, input, and dialog nodes and collection items accept `disabledReason`:

```ts
{
  kind: "button",
  id: "pair",
  label: "Pair",
  disabled: !controller,
  disabledReason: { en: "No controller is connected.", pl: "Nie podłączono sterownika." },
  action: { actionId: "pair" },
}
```

Settings applies these rules:

| Case | Behavior |
| --- | --- |
| A disabled node has a reason | Settings shows the reason as text with the control. The control's description refers to that text. The reason is not part of the control's label. |
| A node is not disabled | Settings does not show its reason. |
| A disabled collection item has a reason | Settings shows the reason once on the item. Each control in the item refers to it. |
| A disabled control in a collection item has a reason | Settings shows the reason under the item's title, not next to the control. Settings shows each different reason of an item one time. Each control refers to the text of its reason. |
| A dialog node becomes disabled while its dialog is open | Settings also shows the node's reason next to the dialog's submit button. |
| The user does not have an action's grant | Eden disables the node and adds a standard reason. A node that the provider already disabled keeps the provider's reason. |

Write the reason as a full sentence that tells the operator what is missing.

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

## Open a panel from an app

An app can show Settings on a panel, for example from an "Edit settings" button.
The command needs no manifest permission:

```ts
import { settings } from "@edenapp/client";

const result = await settings.openPanel("eden.appearance");
if (!result.success) showNotice(result.message);
```

Eden launches Settings, or focuses it when it already runs, and selects the panel.
Use the panel ID: `eden.<category>` for a built-in panel, `app.<appId>` for manifest settings,
or the ID of a host-registered panel.
The session user's grants decide if the panel opens.
A failed result has an `error` code:

- `panel-unavailable`: the panel does not exist, or the session user cannot see it.
- `display-unavailable`: no single installed app can show settings panels.

The host uses [`eden.settings.openPanel`](main-process-api.md#show-a-notification) for the same purpose.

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
