# Use the host API

[Handbook](README.md) · Prerequisite: [Create a consumer](consumer-development.md)

`createEden()` returns the host API for trusted Electron main-process code.
Use it to manage your desktop and connect product integrations.
Apps use the [client API](ipc-architecture.md) instead.

## Wait for startup

```ts
import { createEden } from "@edenapp/sdk";

const eden = createEden();
await eden.whenReady();

const packages = eden.packages.list({ showHidden: true });
const daemons = await eden.runPromise(eden.daemons.list());
```

Call `createEden()` before Electron readiness. It starts Eden when Electron is ready.
`whenReady()` resolves only after startup completes. It rejects if startup fails.
Wait for it before using operational APIs.

`eden.state` is `created`, `starting`, `ready`, `failed`, `stopping`, or `stopped`.
Settings panel registration is available before readiness and while Eden is running.

## Execute host work

Snapshot reads return values immediately. Asynchronous methods return lazy Effects.
Creating an Effect does not perform the work. Pass it to `eden.runPromise()`:

```ts
const work = eden.users.list();
const users = await eden.runPromise(work);
```

For host code that imports Effect, install it as a direct dependency.
Use a version compatible with the SDK; the current source uses Effect 4:

```bash
npm install effect@^4.0.5
```

Compose related steps before executing them:

```ts
import * as Effect from "effect/Effect";

const user = await eden.runPromise(Effect.gen(function* () {
  const profile = yield* eden.users.create({
    name: "Operator",
    password: "local-example-only",
    grants: ["apps/launch/*", "settings/*"],
  });
  yield* eden.users.setDefaultUsername(profile.username);
  return profile;
}));
```

Execution is sequential here. The steps do not form a storage transaction.
Expected failures use the Effect error channel. Use Effect recovery operators
when the host needs to handle a particular domain failure.
Input validation also runs when the Effect executes.

Use `eden.runFork(work)` for background work owned by this runtime.
It returns a fiber. Eden interrupts and awaits owned background work during shutdown.
Use the host runners so the work uses the owning runtime's resources and lifetime.

## Select a domain

| API | Supported work |
| --- | --- |
| `eden.packages` | List, inspect, install, remove, and reload apps or DLCs |
| `eden.daemons` | Read definitions and start, stop, or restart services |
| `eden.users` | Manage accounts, passwords, grants, and the default user |
| `eden.sessions` | Read the current user, log in, and log out |
| `eden.appearance` | Read presets and change wallpaper |
| `eden.associations` | Read and configure capability providers |
| `eden.settings` | Register host-owned Settings panels and open Settings on a panel |
| `eden.notifications` | Show and remove host notifications |
| `eden.volumes` | Register mounted directories and coordinate safe removal |
| `eden.operations` | Observe accepted work across the runtime |

See the [public domain contracts](../packages/sdk/src/api/control-plane.ts)
for method signatures and failure types.
See [Settings contracts](../packages/sdk/src/api/settings.ts) for panel registration.

For example, install an archive from a host filesystem path:

```ts
const manifest = await eden.runPromise(
  eden.packages.install("/srv/packages/notes.edenite"),
);
```

Stop an installed app before replacement or removal.
Built-in apps and development apps cannot be replaced through package installation.

## Show a notification

```ts
const { id } = await eden.runPromise(
  eden.notifications.push({
    title: { en: "Update ready", pl: "Aktualizacja gotowa" },
    message: "Version 1.2.0 is ready to install.",
    actions: [{ id: "open", label: { en: "Open", pl: "Otwórz" } }],
    onAction: () => void eden.runPromise(eden.settings.openPanel("vendor.updates")),
  }),
);

// When the subject of the notification ends:
eden.notifications.remove(id);
```

Text can be a string or localized text. Eden uses the session locale when you push.
Without `timeout`, or with `0`, the notification stays until the operator dismisses it or you remove it.
`onAction` receives the ID of the clicked action. It is required with `actions`.
The display shows notifications pushed before it started.
`remove` ignores IDs that are unknown or already removed.
Eden disposal removes host notifications.

Eden keeps a history of the last 50 notifications that the operator dismissed or that timed out.
A notification that you remove, or that closes when the operator uses its action, does not go into the history.
History entries do not have actions. Eden keeps the history in memory and clears it when a different user starts a session.
Only the display provider, the app with `notification/display` that called `notification/register-display`, can read or change the history.
It uses `notification/history`, `notification/history-remove`, and `notification/history-clear`, and it receives the full list in the `notification/history-changed` event.

`eden.settings.openPanel(panelId)` shows the Settings app on the panel and launches it when needed.
It uses the authority of the current session's user.
It fails with `SettingsPanelUnavailable` when the panel does not exist or that user cannot open it.

## Observe changes

Change subscriptions return an unsubscribe function:

```ts
const unsubscribe = eden.daemons.onChanged((status) => {
  console.info(status.appId, status.state);
});

// When this integration stops:
unsubscribe();
```

Repeated unsubscribe calls are safe.
Callbacks receive notifications. Eden does not wait for asynchronous callback work before continuing an operation.
Use an explicit host operation when later work must wait for completion.

Returned profiles, manifests, and snapshots are copies.
Change state through API methods. Editing a returned object does not update Eden.

## Keep host authority in the main process

Host methods run with host authority. They do not inherit an app caller's permissions.
Keep the host object out of preload bridges and renderer-selected method dispatch.
Apps request authorized work through typed shell commands.

Configure capability providers through `eden.associations`.
Use declared capability permissions to find defaults, such as `file-picker/display`.
Provider selection lets a consumer replace a system app without changing the integration.

For host extensions, see [Settings panels](settings.md#host-registered-panels),
[mounted drives](filesystem.md#registering-mounted-drives), and [power providers](power-management.md).

## Stop the runtime

```ts
await eden.dispose();
```

Electron quit already waits for Eden cleanup.
Use explicit disposal when your host needs to stop Eden itself.
Repeated calls await the same cleanup.
Disposal before Electron readiness prevents startup.
During disposal, Eden cancels operations that support cancellation.
It waits for these operations to complete cleanup. Other operations must finish.
Eden then stops apps and releases runtime resources.

## Configure logging

Configure logging before constructing Eden:

```ts
import { configureLogger, createEden, log } from "@edenapp/sdk";

configureLogger({ minLevel: "info", format: "pretty" });
log.info("Starting desktop");
const eden = createEden();
```
