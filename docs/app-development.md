# Create an Eden app

[Handbook](README.md) · Next: [APIs and messages](ipc-architecture.md)

An Eden app is a web frontend, a Node.js backend, or both.
Its `manifest.json` declares the entry files and system permissions.
This chapter starts with a Solid frontend. Other web frameworks can use the same APIs.

## Generate a project

Run this command from the directory that will contain your app:

```bash
npx --package @edenapp/scripts eden-build scaffold-solid com.example.notes ./notes --mode consumer --name Notes
cd notes
npm install
npm run dev:eden
```

The generator creates a Solid and Vite project with a manifest.
`--mode consumer` selects a project with published package dependencies.
SDK contributors use `--mode sdk` inside this workspace.

`dev:eden` runs the app in a version-matched Eden development host.
The first run downloads that host. Later runs reuse the cache.
You should see the generated app inside Eden, with its window frame and theme.
Edit `src/App.tsx` to check renderer reload.

A browser running only `npm run dev` does not supply Eden's injected APIs.
Use `npm run dev:eden` when testing system commands or app communication.

## Know the project files

```text
notes/
├── manifest.json
├── icon.svg              # add this icon below
├── package.json
├── index.html
├── vite.config.mts
├── tsconfig.json
└── src/
    ├── index.tsx
    └── App.tsx
```

Vite writes the frontend to `dist/` during a production build.
The generated Vite config uses `base: "./"` so built asset paths work inside Eden.
Keep that setting if you change the build configuration.

## Add an icon and configure the manifest

Create `icon.svg` in the app root:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect x="8" y="4" width="48" height="56" rx="8" fill="#4968b8" />
  <path d="M20 20h24M20 32h24M20 44h16" stroke="white" stroke-width="4" />
</svg>
```

Use this manifest for a Notes app that stores a draft in its app database:

```json
{
  "id": "com.example.notes",
  "name": "Notes",
  "version": "1.0.0",
  "icon": "icon.svg",
  "frontend": { "entry": "dist/index.html" },
  "build": { "command": "npm run build" },
  "window": {
    "mode": "both",
    "defaultMode": "floating",
    "defaultSize": { "width": 800, "height": 600 },
    "minSize": { "width": 400, "height": 300 }
  },
  "permissions": ["db/rw"]
}
```

Entry and icon paths are relative to the app root.
Use a stable reverse-domain ID. Other apps and user grants refer to that ID.

`window.mode` accepts `floating`, `tiled`, or `both`.
For `both`, `defaultMode` selects the initial mode.
Without it, Eden prefers tiled mode when desktop tiling is enabled.
Eden injects the window frame and EdenCSS by default.

If your app has its own top bar, set `window.injections.appFrame` to `"controls"`.
Eden then does not add a title bar. It puts the window controls at the right end of your bar:

```css
.top-bar {
  height: 60px;
  padding-right: var(--eden-app-frame-controls-width, 12px);
}
```

- Put the bar at the top of the window. For a height other than 60 px, set
  `--eden-app-frame-header-height` on `:root`.
- The controls stay above your dialogs. Keep dialogs below
  `--eden-app-frame-controls-height`.
- The controls use the text color of `body`.
- Add `data-eden-drag-region` to the bar, so that the user can drag a floating window by it.
  Buttons, links, and fields in the bar continue to operate.

The [manifest types](../packages/types/AppManifest.d.ts) list all fields.
Add [file handlers](filesystem.md#opening-files-and-picking-locations),
[settings](settings.md#app-manifest-settings), or [DLC extension points](dlc-packages.md) as needed.

## Save a draft through the client

Install the typed client:

```bash
npm install @edenapp/client
```

Replace `src/App.tsx` with this component:

```tsx
import { db } from "@edenapp/client";
import { createSignal, onMount } from "solid-js";

export default function App() {
  const [text, setText] = createSignal("");
  const [status, setStatus] = createSignal("Loading draft…");
  const [ready, setReady] = createSignal(false);

  onMount(() => {
    void db.get("draft").then(({ value }) => {
      setText(value ?? "");
      setReady(true);
      setStatus("Ready");
    }).catch((error) => setStatus(String(error)));
  });

  async function save() {
    try {
      await db.set("draft", text());
      setStatus("Saved");
    } catch (error) {
      setStatus(String(error));
    }
  }

  return (
    <main class="eden-flex-col eden-gap-md eden-p-md">
      <label for="draft">Draft</label>
      <textarea class="eden-textarea" id="draft" value={text()} disabled={!ready()}
        onInput={(event) => setText(event.currentTarget.value)} />
      <button class="eden-btn eden-btn-primary" disabled={!ready()} onClick={() => void save()}>Save</button>
      <p role="status">{status()}</p>
    </main>
  );
}
```

Type text, save it, and reopen the app. The draft should return.
Database commands store values under the calling app's namespace.
Use [filesystem commands](filesystem.md) when users need named files on a volume.

The client returns Promises and uses the host's injected API.
The app needs each command's permission in its manifest.
Some commands also check the active user's grants.
See [client arguments and subscriptions](../packages/client/README.md).

## Build the UI

Use [EdenCSS](../packages/sdk/edencss/README.md) for layout, controls, colors, and spacing.
Its styles are available inside Eden without an app import.
Prefer its tokens and components before adding custom CSS.
Test the UI in both light and dark themes and at narrow window sizes.

Add `@edenapp/types/global` to the frontend's TypeScript `types` array when configuring a project yourself.
The generated project already includes it.
For Solid helpers, see [Solid Kit](../packages/solid-kit/README.md).

## Know what the frontend can access

Eden gives each local app its own web origin, such as `eden-app://com.example.notes`.
This address serves only the files in the app's package folder.
The frontend cannot read `file:` URLs, other files on the device, or the packages of other apps.
Use the [filesystem commands](filesystem.md) for user files, and [DLC resources](dlc-packages.md) for add-ons.

Obey these rules when you load package files:

- Use relative URLs, such as `./assets/icon.svg`, `import.meta.url`, or `document.baseURI`.
  A path that starts with `/` does not work. For Vite, set `base: "./"`.
- Do not store or compare the full URL. A part of its path is different at each launch.
- Do not include links that lead out of the package folder. Eden does not follow them.
- Do not open package pages with `window.open()`. The address works only in the app's own view.
- For a Content Security Policy, `'self'` includes the package files. Allow `eden-dlc:` and `eden-file:` separately.

The app's window stays at the app's address. A frontend with an HTTP entry stays at the origin that its first load reaches, after any redirects.
Eden refuses links, forms, and redirects that lead the window to another address, and writes a warning to the log.
A remote app that signs in at another origin must do so without leaving its own origin.
Download links to other origins are refused too: fetch the file, and offer it with a `blob:` URL.

Web storage, such as `localStorage` and IndexedDB, belongs to one app and stays between launches.
Prefer database commands, because Eden also separates their data by app.

An app view can use the network, copy to the clipboard after a user action, and show fullscreen content.
Eden refuses all other browser permissions, such as the camera, the microphone, location, screen capture,
web notifications, and reading the clipboard. A user can still paste.
These permissions also apply to HTTP frontends and development apps.

## Show a button in the shell tray

An app with the `tray/register` permission can show buttons in the shell dock:

```ts
import { tray } from "@edenapp/client";

await tray.subscribe("clicked", ({ id }) => {
  if (id === "inbox") openInbox();
});
await tray.register("inbox", inboxSvg, "Inbox", {
  badge: 3,
  badgeTone: "warning",
});
await tray.update("inbox", { badge: 0 });
```

The icon is SVG markup text, 64 KiB maximum. To use an SVG file, read it in the app and send its text.
The shell uses only the shape of the icon and draws it in its text color.
The label is the button's accessible name and tooltip.
A badge greater than 0 shows a count on the button.
`badgeTone` sets the badge colour: `"info"` (the default), `"success"`, `"warning"`, or `"danger"`.
`update` without `badgeTone` keeps the current tone.
`register` with an ID that the app already uses replaces that button.

Only the app that registered a button receives its `clicked` event.
The buttons stay until `tray.remove(id)` or until the app process stops.
All apps together can show 6 buttons. A registration above this limit fails.

The app with `tray/display` draws the tray. It reads `tray.list()`,
follows the `changed` event, and reports taps with `tray.click(appId, id)`.

## Add a backend when needed

Declare a compiled Node.js entry alongside the frontend:

```json
{
  "backend": { "entry": "backend/dist/index.js" },
  "frontend": { "entry": "dist/index.html" }
}
```

Bundle backend dependencies into that entry.
For a source file at `backend/src/index.ts`, one build command is:

```bash
npm install --save-dev esbuild @types/node
npx esbuild backend/src/index.ts --bundle --platform=node --format=esm --outfile=backend/dist/index.js
```

Include this backend build in the app's build script alongside the frontend build.
Use `worker.edenAPI` or the same `@edenapp/client` imports for Eden commands.
Use [AppAPI](ipc-architecture.md#connect-a-frontend-to-its-backend) for frontend/backend requests.
A backend is trusted Node.js code and can use host Node APIs directly.
Eden permissions govern Eden commands; they do not sandbox Node APIs.

A backend-only app can run as a [daemon](processes-and-daemons.md).

## Control development startup

`eden-build dev` finds the root `scripts.dev`, then `frontend/scripts.dev` for the frontend.
For a backend, it checks `backend/scripts.dev`, then root `scripts.dev:backend`.
Set explicit commands when your layout differs:

```json
{
  "development": {
    "frontend": {
      "command": "npm run dev -- --port {port}",
      "url": "http://127.0.0.1:{port}"
    },
    "backend": { "command": "npm run dev:backend" }
  }
}
```

These commands run as trusted local repository commands.
Renderer changes use Vite HMR.
Manifest and compiled backend changes restart the app and preserve its window bounds.
Restart `eden-build dev` after changing the app ID or development commands.

Use `eden-build dev --reset` to clear this app's `.eden-dev/` profile.
Use `--host-path <built-host-directory>` to select a local built host.
`--offline` requires a cached host. If it is missing, run once without `--offline` to download it.
Ignore `.eden-dev/` in version control.

## Package and distribute

Install Genesis as a development tool:

```bash
npm install --save-dev @edenapp/genesis
npm run build
npx genesis validate .
npx genesis build . -o ../notes.edenite
```

Genesis also executes the app's `build.command` when bundling.
Keep output archives outside the app source directory.
A manifest version takes precedence over the version in a sibling `package.json`.

App builds run concurrently when a consumer builds several apps.
Set `build.concurrent` to `false` if this app's build needs to run alone.

Open the archive with Eden's Installer, or let a consumer include the app at build time.
Stop the installed app before replacing or removing it.
Test the installed archive as well as the development source.
See [Genesis](../packages/genesis/README.md) for archive commands.
