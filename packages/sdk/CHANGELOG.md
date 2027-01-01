# @edenapp/sdk

## 0.24.0

### Minor Changes

- 045fdcc: Type accented letters of European languages on the on-screen keyboard: hold a letter, slide to the form you want, and lift the finger.
- c734f7d: Apps can show Settings on a panel with `settings.openPanel(panelId)`. Eden launches or focuses Settings on that panel when the session user can see it, and answers `panel-unavailable` or `display-unavailable` otherwise.
- a02ca81: Add `@edenapp/solid-kit/page-storage`, which keeps the scroll position, search text, and filters of a view while it is unmounted and can open a list at its current row. Files and the file picker use it to return to the same place in a folder after going back or up.

### Patch Changes

- 628e4e3: List the apps in All Apps by name.
- 29b15a7: Show the dates in the file list of Files and the file picker in the system language.
- 29723a4: Sort file names by the numbers in them, so "part 2" comes before "part 10" in Files and the file picker.
- a811b40: Accept spaces and national letters in the names of new and renamed files and folders.
- db1b1ca: In the file picker, open a new folder after creating it, and show why a folder cannot be created in the New Folder dialog.
- b9b02ea: Keep the file extension when a file is saved under "All supported files" with a name typed without one.
- e44cf8f: Put the cursor in the password field when a user is chosen on the sign-in screen, and empty the field after a wrong password so that the next attempt starts clean.
- dfaa94e: Make the numeric on-screen keyboard easier to read with larger characters and a clearer minus sign, and swap the minus and decimal point keys.
- 52c521a: Show the notification drawer and the notification buttons in the system language.
  - @edenapp/types@0.24.0
  - @edenapp/genesis@0.24.0

## 0.23.0

### Minor Changes

- 562b360: Rework the Package Installer. It shows the package's own icon and ID, the version change, the app it replaces, and what the package can do on the device in plain English or Polish. It explains why a package cannot be installed and repeats a failed installation. An installation continues when its window closes, and a notification tells the result.

  `package/get-info` returns a `digest`, and `package/install` accepts it to install only the file that was inspected. `package/get-file-icon` returns the icon of a package file that is not installed.

  Manifest descriptions accept locale maps, which Settings and the installer show in the active language. Manifests with a malformed name, version, author, description, permission, or grant are refused when a package is built, inspected, or installed. Packages that are already installed still load, with a warning in the log.

- 4b8816b: **Breaking for app authors:** each local app now runs at its own `eden-app://` address, which serves only the files in its package folder. App windows cannot read other files on the device or the packages of other apps, except through Eden commands. Load package files with relative URLs. Paths that start with `/`, `file:` URLs, links that lead out of the package, and package pages in new windows do not work.

  App windows cannot use the camera, the microphone, location, clipboard reading, and other browser permissions. They can still use the network, copy to the clipboard, and show fullscreen content. These rules apply to the whole default session of Electron: a host product's own windows in that session lose browser permissions too, and permission handlers that the product sets there and those of Eden replace each other.

  An app window stays at its own address: a local app at its `eden-app://` address, and an app with an HTTP frontend at the origin that its first load reaches. Eden refuses links, downloads by link, and redirects to other addresses in the window, and writes them to the log.

  Web storage now belongs to one app. At the first start, Eden copies the `localStorage` values whose key starts with the app's ID. Other `localStorage` values, IndexedDB databases, and caches that apps kept in the shared storage do not move.

- cc0816c: Install, replace, and remove DLCs of a running daemon. Eden stops the daemon for the change and starts it again.
- 151648f: Hosts can register a volume with `hidden: true`. Files, file pickers, and other apps that list volumes do not show it. Apps that know its ID can still use its files, so this does not restrict access.

### Patch Changes

- Updated dependencies [562b360]
- Updated dependencies [cc0816c]
- Updated dependencies [151648f]
  - @edenapp/genesis@0.23.0
  - @edenapp/types@0.23.0

## 0.22.0

### Minor Changes

- 704cd2a: `@edenapp/babel` includes the shared `common.*` labels instead of loading them from the system, so they are available without a host, fall back to English, and can be replaced by an app's own `common.*` translations. Import them from `@edenapp/babel/common`. The `i18n/get-common` command and `loadCommonTranslations` are removed: rebuild apps that use an older `@edenapp/babel`.
- dfc9147: Apps with their own top bar can set `window.injections.appFrame` to `"controls"`. Eden then puts the window controls in that bar instead of adding a title bar above it.

### Patch Changes

- Updated dependencies [dfc9147]
  - @edenapp/types@0.22.0
  - @edenapp/genesis@0.22.0

## 0.21.1

### Patch Changes

- @edenapp/types@0.21.1
- @edenapp/genesis@0.21.1

## 0.21.0

### Minor Changes

- 0afa810: Apps can declare global actions in the manifest `actions` field, with a label, icon, default keys, and a `whenStopped` policy that can launch a stopped app. An app handles its actions with `action.handle()`, or `useAction()` in Solid Kit, and sets their availability with `action.setAvailability()`. Apps with `action/read` list every installed app's actions with `action.list()`. Eden adds an `eden/open/<appId>` action for each launcher app, which opens it or brings it to the front.
- 09fe134: Apps with the `input/source` permission can register external input sources, such as an operator panel, with `input.registerSource()` and report key presses and releases with `input.report()`. Users bind a source's keys to global actions like keyboard keys, and the bindings stay while the source is offline. Apps with `shortcut/read` list the sources with `shortcut.sources()`.
- 677adaa: Eden keeps a history of the last 50 dismissed or timed-out notifications for the session user. The toaster shows it in a Notifications drawer opened from a shell tray button, whose badge counts unseen timed-out notifications. Display providers manage the history with `notification.history`, `historyRemove`, and `historyClear`, and the `notification/history-changed` event. `notification.dismissed` now requires a `reason`: `"dismissed"`, `"timeout"`, or `"action"`.
- b0d6700: Apps with the `tray/register` permission can show buttons with an icon, a label, and a badge in the shell dock with `tray.register` and `tray.update`, and receive taps through the `tray/clicked` event.
- 662ba0a: Eden binds keys and other triggers to global actions per machine. A bound key runs its action wherever focus is, and every other key still goes to the focused app. Manifest `defaultKeys` apply unless the machine overrides them. Apps with `shortcut/read` list the bindings with `shortcut.list()`, and apps with `shortcut/manage` change them with `shortcut.set()`, `clear()`, `reset()`, and `capture()`. Genesis validates default keys, and consumers can reserve keys with `shortcuts.reservedKeys`. Users edit bindings in the new Shortcuts panel of Eden Settings.

### Patch Changes

- 8c8b447: Apps can subscribe to events whose permission comes from a user grant, and stop receiving them when the session user loses the grant.
- adb6766: Text typed with the on-screen keyboard fires a `change` event when the user leaves the field or presses Enter in a single-line field, as typing on a physical keyboard does.
- 79d3fc3: Toast notifications have a calmer look: a plain card with an icon for the notification type, and a thin bar that shows the remaining time.
- Updated dependencies [662ba0a]
  - @edenapp/genesis@0.21.0
  - @edenapp/types@0.21.0

## 0.20.0

### Minor Changes

- 76c9d88: Hosts can show notifications with `eden.notifications.push` and `remove`, and open the Settings app on a panel with `eden.settings.openPanel`. Notifications pushed before the toaster starts now appear once it does.

### Patch Changes

- @edenapp/types@0.20.0
- @edenapp/genesis@0.20.0

## 0.19.0

### Minor Changes

- ede6b13: Add `fs.streamUrl(handle)`, which returns an `eden-file:` URL for a file handle opened for reading. App views can use the URL in media elements or `fetch()` to stream and seek large files with HTTP range requests, without loading the complete file. The response declares the media type from the file extension, or from the file content when the extension is unknown. The URL works only in the view that requested it and stops working when the handle closes. DLC resource URLs also answer range requests.
- f705a62: Number fields select their value when they get focus, so the first key replaces it, as on a calculator. A tap in the field places the caret. This applies to inputs with `inputmode="numeric"` or `"decimal"`; the on-screen keyboard cannot replace the selected value of a `type="number"` input. A press held while the keyboard opens no longer drags the selected value.
- ebfc65a: Add Media Viewer, a built-in app that shows pictures and plays videos. It opens common image formats (JPEG, PNG, APNG, GIF, WebP, AVIF, SVG, BMP, ICO), videos (MP4, M4V, WebM, MKV, MOV, OGV), and such files without an extension. It moves through the media files of the same folder and follows changes to that folder. Pictures fit the window or show at actual size, and can be zoomed, panned, and rotated with the mouse, trackpad, touch, or keyboard. Videos have play, seek, loop, and volume controls, and the volume is kept between files and sessions. A full-screen mode fills the app window. The context menu opens the file in another app, shows its folder, or moves it to Trash. Press `?` to see all keyboard shortcuts.

### Patch Changes

- Updated dependencies [ede6b13]
  - @edenapp/types@0.19.0
  - @edenapp/genesis@0.19.0

## 0.18.4

### Patch Changes

- 6351720: Draw the on-screen keyboard at the configured interface scale when it first opens, so its keys fill the keyboard window.
  - @edenapp/types@0.18.4
  - @edenapp/genesis@0.18.4

## 0.18.3

### Patch Changes

- 023c2fb: The `storage` section in `eden.config.json` seeds initial values into an app's own storage (`eden.db`). Eden applies it once and does not overwrite keys that already exist.
- Updated dependencies [023c2fb]
  - @edenapp/types@0.18.3
  - @edenapp/genesis@0.18.3

## 0.18.2

### Patch Changes

- Updated dependencies [96a9d9f]
  - @edenapp/types@0.18.2
  - @edenapp/genesis@0.18.2

## 0.18.1

### Patch Changes

- e3104fe: Settings panels can show a banner image, such as a product logo, above the panel title.
- Updated dependencies [e3104fe]
  - @edenapp/types@0.18.1
  - @edenapp/genesis@0.18.1

## 0.18.0

### Minor Changes

- 63565aa: Settings panel action handlers can fail with `SettingsPanelActionFailure` to tell the operator why an action failed. The Settings app shows its localized message, and an optional detail, in the panel's failure notice. Other failures still show only "Operation failed". `SettingsPanelError.message` is now `SettingsPanelLocalizedText`, and the error has an optional `detail`.
- 06a6585: A Settings panel action can declare `file` to make the operator pick a file for it. Settings opens the file picker and sends the picked location; Eden resolves it as the session user, follows links, and accepts only a regular file with a declared extension. `file.withPath` gives the provider the file's real path and keeps its volume mounted while that work runs, also in a job that outlives the action. Releasing the panel registration interrupts that work.
- fe6dff9: Settings panel nodes and collection items accept `disabledReason`. The Settings app shows it as text with a disabled control, and Eden adds a standard reason to controls it disables because the user lacks an action's grant.
- d892473: Settings panel providers can call `context.hasGrant(grant)` to check a grant for the session user with Eden's panel access rules.
- 92092e9: Settings panel status rows accept `format: "code"`. Settings shows the value in a monospace font that wraps at any character, and collapses a value longer than three lines behind a "Show full value" button, so a panel can show a fingerprint, hash, or path without an extra action.
- 8ea5a7c: Settings panel status nodes accept `progress`, a `{ completed, total }` amount or `"indeterminate"`, which Settings shows as a progress bar on the row.

### Patch Changes

- 23c3125: EdenCSS checkboxes, radios, toggles, and the modal close button take taps in an area of at least `--eden-layout-control-min-size` (44px) in both directions. They look the same and take the same space in the layout.
- 03e87b7: EdenCSS shows disabled checkboxes, radios and toggles as disabled: they fade like disabled buttons and inputs, and hovering them no longer highlights them.
- f5e86fa: Modal body text breaks a word that is wider than the dialog, such as a long hash, instead of overflowing it. Text still wraps at spaces first.
- 896f3d4: A file picker opened while another view's picker is open no longer fails. It waits and opens when the current picker closes, or at once on **Force open**, and the selection goes to the app that opened it. Dismissing the "File picker is busy" notification cancels the waiting picker, and the notification goes away when the picker stops waiting.
- 7c4250a: Report a Settings panel action that completed as successful, even when the session changed while it ran. Document that actions must be short and that longer work runs as a provider-owned job.
- 0f2bb35: Settings shows a running panel action as busy only on its own panel. Before, controls on other panels with the same layout, and every control of the Daemons panel, were disabled until the action ended.
- c745f46: Settings shows a failed panel action's notice only on that action's panel. Before, the notice followed the operator to other panels, stayed after the operator left and returned, and disappeared when any other action started.
- 7c8e597: Settings reads a panel or the panel catalog at most once at a time, so a burst of panel invalidations no longer causes a burst of reads, and an older catalog read can no longer replace a newer one.
- 092508f: Settings shows each text of a panel node once. Buttons no longer repeat their label next to the button. Dialog and collection nodes show their label and description, and radio options show their description.
- a77a7f8: Settings now checks every `validation` rule of panel input nodes and dialog fields, including `pattern`, `min`, `max`, and `step`, before it sends a value, and shows a translated message next to the field. The rules have their HTML meaning: a `pattern` must match the whole value, and text rules do not apply to an empty field that is not `required`. A number field no longer sends an empty value as 0, and text that is not a number is not sent.
- Updated dependencies [63565aa]
- Updated dependencies [06a6585]
- Updated dependencies [fe6dff9]
- Updated dependencies [d892473]
- Updated dependencies [92092e9]
- Updated dependencies [8ea5a7c]
  - @edenapp/types@0.18.0
  - @edenapp/genesis@0.18.0

## 0.17.2

### Patch Changes

- @edenapp/types@0.17.2
- @edenapp/genesis@0.17.2

## 0.17.1

### Patch Changes

- @edenapp/types@0.17.1
- @edenapp/genesis@0.17.1

## 0.17.0

### Patch Changes

- @edenapp/types@0.17.0
- @edenapp/genesis@0.17.0

## 0.16.0

### Minor Changes

- 8472765: EdenCSS controls are touch-friendly. Buttons, inputs, and selects are at least `--eden-layout-control-min-size` (44px) high, and buttons are at least that wide at every size. `.eden-btn-square` is exactly that size. Hover styles apply only on devices that can hover, and buttons, list items, sidebar items, tabs, and interactive cards show a pressed state.
- 72450f6: Apps can show notices inside their window with `NoticeProvider` and `useNotices` from `@edenapp/solid-kit/notices`: failures stay until dismissed, repeated reports are counted, and condition notices last while their cause is true. EdenCSS adds the matching `eden-notice` styles.

### Patch Changes

- 35e3ad4: EdenCSS no longer draws ovals: sidebar item counts and labels (`eden-sidebar-item-meta`) have rounded corners, `eden-rounded-full` gives a pill on elements that are not square, and fixed-size circles such as `eden-badge-dot` and `eden-spinner` keep their shape in crowded flex rows.
  - @edenapp/types@0.16.0
  - @edenapp/genesis@0.16.0

## 0.15.2

### Patch Changes

- fffc566: Fix settings actions with parameters, including display brightness, failing when reactive panel state is sent across Electron IPC.
  - @edenapp/types@0.15.2
  - @edenapp/genesis@0.15.2

## 0.15.1

### Patch Changes

- 7d204e5: Consumers can set `homeDirectory` to keep the Home volume in a folder outside `dataDirectory`, such as an existing data partition. Account folder restrictions apply inside it as before.
- Updated dependencies [7d204e5]
  - @edenapp/types@0.15.1
  - @edenapp/genesis@0.15.1

## 0.15.0

### Minor Changes

- 8ab978e: Add `@edenapp/client` with generated, typed system commands and event subscriptions for frontend and backend apps, including positional required arguments, optional settings, and operation controls.
- 39e850b: Eden keeps all of its data under one `dataDirectory`, with the Home volume in `home`, installed packages in `apps`, and accounts, settings, app storage, and default apps in `system`. It replaces the `appsDirectory` and `userDirectory` options and defaults to `eden` in Electron's `userData` directory. Existing data in the previous locations is not migrated. Apps can no longer read or change system data through the Home volume, and package IDs that match system database names are now allowed.
- 2b43225: Files address bar search finds files and folders at any depth with case-insensitive fuzzy matching, and shows the best and nearest matches first. Results update while the search continues, with the number of searched items. Choosing a file result opens its folder with the file selected.

  **Breaking:** `fs/search` is now a stream command. It sends the best results so far and the number of searched entries until the search completes, instead of one result array. `limit` accepts at most 1000.

- 37c6acd: Files lets users pin folders with customizable color markers that remain recognizable in the folded sidebar. Ongoing operations appear in sidebar activity, with progress details and copy cancellation available in either sidebar mode.
- cf3eeea: Files and the file picker show display options as a menu with the current view, size, and sort order checked. In Files, New Folder and New File are grouped under one New menu.
- b1eb229: Add a recoverable Trash for Home. Apps can move items to Trash, list the items the user can access, restore them to the original or another location, delete them permanently, and subscribe to Trash changes. Volumes report whether they support Trash. Files shows Trash in the sidebar with restore and permanent-delete controls.
- 41357aa: Support local, removable, and mounted network volumes that the consumer registers. Files and the file picker let users change between volumes, show Home and drive-type icons, keep read-only volumes read-only, and handle disconnected drives. Home addresses stay the same across accounts, and the consumer can restrict access to shared or overlapping folders.

  Files can safely remove drives through an OS operation that the consumer supplies. Safe removal requires a permission. It finishes running file operations, waits for open file handles to close, and tells the user when the drive can be unplugged. Volumes on the same physical device are removed together. Apps can keep file handles open across operations, and Eden closes them when their owner exits.

  `fs.lstat` inspects symbolic links without following them. `fs.delete` and `fs.move` act on the symbolic link itself, and copies keep the original link targets. A failed overwrite restores the destination, and a move across filesystems keeps the copied files if Eden cannot delete the source.

  **Breaking:** File commands that take one address now take a `location` property with the volume and path. Raw picker selections return `locations[]`, and single-selection picker helpers return the first selected location.

- 11c0e4a: Create Electron hosts with `createEden(config)`. Asynchronous host APIs return lazy Effects that compose before execution through `eden.runPromise` or `eden.runFork`; `dispose()` explicitly shuts down the host. Host settings and power providers also return Effects, with their contracts exported by the SDK. Sandboxed apps keep the Promise-based Eden client.
- 0153e67: Add typed long-running IPC operations with immediate acceptance and guaranteed capacity per app. Apps can observe progress, completion, and failures. Built-in apps display operation progress and status. Solid apps can use `createOperation` and `OperationStatus` for their own UI.
- 7a39b41: Add stream commands, which send results to the calling app while their work continues. Generated client methods return a stream that apps read with `for await`, with backpressure and cancellation. Eden stops a stream when its view or backend closes, or when its view reloads.
- 2484d8a: Remove the built-in Web Browser app and the `frontend.allowEmbedding` option that disabled response security headers.
- 37c6acd: Add collapsible EdenCSS sidebars and Solid Kit sidebar components with accessible controls and responsive defaults. Files and Settings let users fold or expand their navigation while preserving their choice during window resizing.

### Patch Changes

- acb1347: Apps that take their version from package.json now load at runtime, both from built packages and when mounted for development. App builds now run again when manifest.json or package.json changes.
- 6d30504: Keep app icon reads within their package directory, including symbolic links.
- 49e28ca: Preserve working AppBus services when duplicate registration is rejected, and allow retrying registrations that fail before completion.
- 36c9e32: Cancel unfinished autostart work and wait for cleanup before logout or account changes complete.
- b1eb229: Files adds file and folder details and clearer operation errors with expandable technical details.
- 5e1d8d7: Preserve installed packages when cleanup after a committed package change fails, and retry leftover cleanup on startup.
- 24a3659: Deliver settings change values only to apps authorized to read them, including after user grants change.
- 2b1dd09: Preserve setting keys such as `__proto__` in responses that return all settings.
- Updated dependencies [acb1347]
- Updated dependencies [39e850b]
- Updated dependencies [2b43225]
- Updated dependencies [b1eb229]
- Updated dependencies [41357aa]
- Updated dependencies [11c0e4a]
- Updated dependencies [0153e67]
- Updated dependencies [7a39b41]
- Updated dependencies [2484d8a]
- Updated dependencies [80295f7]
  - @edenapp/genesis@0.15.0
  - @edenapp/types@0.15.0

## 0.14.0

### Minor Changes

- f878857: Replace host settings panel declarations and state overlays with complete validated resolved views, typed action envelopes, stable-ID reconciliation, resolved collection rows, and independently authorized same-owner nested panels. This intentionally replaces the pre-1.0 panel API without a compatibility adapter.

  Allow trusted hosts to register panels without an additional grant, so public parent panels and children that inherit their ancestors' access rules use the same registration API.

  Keep controls synchronized after rejected or unchanged actions, isolate radio selections between node instances, and discard dialog drafts and errors when fields disappear or change input kind.

  Keep settings navigation and management views usable in narrow spaces by collapsing the sidebar to labeled icon actions and reflowing daemon and package details around their available panel width. Render resolved settings in grouped, responsive rows instead of leaving the new panel markup unstyled, and match select pickers to their controls with consistent Eden styling, centered values, and option heights.

### Patch Changes

- 835802b: Keep native window focus unchanged when sending on-screen keyboard actions to an app.
- a42bfbe: Allow the on-screen keyboard to insert and delete characters in native number inputs.
- Updated dependencies [f878857]
  - @edenapp/types@0.14.0
  - @edenapp/genesis@0.14.0

## 0.13.0

### Minor Changes

- 7ebd35d: Add app-bound DLC manifests, secure `.edenite` packaging and extraction, built-in DLC bundling, unified package installation and removal, transactional host-aware lifecycle handling, host-scoped JavaScript module resource URLs, trusted main-process inventory APIs with package-size details in Settings, optional host file-handler extensions, binary filesystem commands, editor-owned contracts for external language highlighters and custom document codecs, and a built-in HTTP request highlighter DLC.
- 9bd04f0: Open a compact spatial layout compass from tiled app titles when adjacent windows are available, with controls to swap positions or temporarily expand across compatible neighbors without persistent gutters or another renderer. Keep layout actions unavailable during an active expansion so they cannot implicitly restore or rearrange the covered split.

### Patch Changes

- a443e42: Scale the built-in file picker and toast notifications, including their overlay bounds, with the configured interface scale.
- d64ffce: Restrict the Foundation renderer to its required shell commands and event subscriptions, and reject shell commands from renderers that are not registered Eden views.
- 817b12b: Lift visible overlay views when the docked on-screen keyboard would obscure their focused field.
- 3ec2420: Open the on-screen keyboard for editable controls nested inside shadow DOM, inherit keyboard placement policies across shadow hosts, discard controls removed by dynamic interfaces, and deliver input to the focused control. Focus the PDF viewer search field whenever its sidebar opens so the keyboard appears without a second click.
- 6128a97: Resize floating app windows from their left, right, and bottom edges, including both bottom corners, with side handles beginning below the title bar so the full top frame remains available for window dragging.
- f9119b2: Add a renderer notification helper with automatically routed action callbacks, reliable cleanup after dismissal, and adoption across Eden's bundled apps.
- Updated dependencies [7ebd35d]
- Updated dependencies [a3fe6ef]
- Updated dependencies [6128a97]
- Updated dependencies [9bd04f0]
  - @edenapp/types@0.13.0
  - @edenapp/genesis@0.13.0

## 0.12.1

### Patch Changes

- d84a2fc: Scale app default, minimum, and maximum window sizes with the configured interface scale, and preserve the logical size of open floating apps when that scale changes.
  - @edenapp/types@0.12.1
  - @edenapp/genesis@0.12.1

## 0.12.0

### Minor Changes

- 41fcd6f: Add system-owned, supervised backend daemons with persistent grant-controlled configuration, fixed Eden execution principals, session-independent lifecycle controls, and a grant-aware Settings management tab.
- a156ad0: Add safe file and recursive-directory transfers with explicit replacement, plus reusable multi-selection explorer controls and in-app destination browsing for Files copy, move, and batch delete workflows.
- 656844d: Add permission-aware native directory watching and live file explorer refreshes, including automatic recovery when an open directory becomes unavailable.
- 01e622b: Add live, grant-aware Settings panels with declarative operation dialogs, an administrative grant catalog, and stable main-process control-plane APIs for apps, daemons, users, sessions, appearance, and app associations.

### Patch Changes

- dd335f4: Run host app catalog queries with the active user's authorization context.
- 14a2705: Keep Process Manager subsection headers visible beneath the floating table header while scrolling.
- e96012c: Preserve an autostarted app's authorized session identity when hot reload restarts it.
- 081155c: Apply the configured interface scale to views created while scale settings initialize.
- 92a61d3: Restore minimized floating app views to their previous bounds when focused again.
- ca788bf: Isolate each Eden host in an independently disposable runtime and add Node and
  real-Electron integration coverage for lifecycle, permissions, persistence,
  views, IPC, processes, and shutdown behavior. Enforce the Electron platform
  boundary through the SDK's Biome checks. Replace mock-heavy control-plane,
  settings, process, filesystem, and file-association tests with runtime
  integration scenarios that use real Eden services and persistence.
- 4bfae27: Display server validation errors beside their matching settings dialog fields.
- 4931d0a: Position system context menus correctly when their opener uses interface scaling.
- 01e622b: Declare Jest and Node types in package TypeScript configurations so test globals are available consistently in editors and type checks.
- 8438cb6: Load installed app sizes only when their detail view is selected.
- f2d7979: Refresh settings panel snapshots when daemon runtime state changes.
- 41aeba2: Skip invalid application settings panels instead of failing Eden startup.
- 14a2705: Add a typed host power provider with permission-gated restart and power-off
  commands, graceful managed-workload shutdown, and built-in eveshell and login
  screen controls.
- a156ad0: Restore all bundled Eden apps when running the SDK development environment.
- d4e77e2: Shut down Eden runtimes cleanly by aborting in-progress startup, draining queued autostarts, cancelling hot-reload watcher setup, and preventing disposed runtimes from restarting.
- 92b2bb8: Keep settings value inputs responsive by committing local drafts after editing.
- fa2c2ad: Account for app interface scaling when lifting web contents above the docked on-screen keyboard.
- 11846b2: Preserve settings control state when an action grant disables the control.
- ac5b8eb: Limit SDK development app bundling to the built-in apps declared in the development configuration, avoiding example apps and the PDF viewer while retaining complete app bundles for SDK builds.
- c8075b0: Centralize dependency versions shared by multiple workspace packages in the pnpm catalog and update dependencies to their latest releases.
- Updated dependencies [41fcd6f]
- Updated dependencies [c7c4e33]
- Updated dependencies [a156ad0]
- Updated dependencies [01e622b]
- Updated dependencies [f2d7979]
- Updated dependencies [14a2705]
- Updated dependencies [656844d]
- Updated dependencies [01e622b]
- Updated dependencies [c8075b0]
  - @edenapp/types@0.12.0
  - @edenapp/genesis@0.12.0

## 0.11.1

### Patch Changes

- fa86d1d: Seed a demo development user in `eden-build dev` so the standalone host no longer opens the login screen with no users. Adds an optional `seedPath` to `EdenConfig` (also settable via `EDEN_DEV_SEED_PATH` in the dev host) to override the location of the seed config JSON file.
- Updated dependencies [fa86d1d]
  - @edenapp/types@0.11.1
  - @edenapp/genesis@0.11.1

## 0.11.0

### Minor Changes

- 826e23c: Add consumer-controlled product branding for SDK-owned interfaces and the
  main Electron window.
- 0c50cbc: Add a cached standalone Eden development host and `eden-build dev` source-app workflow.

### Patch Changes

- Updated dependencies [826e23c]
- Updated dependencies [0c50cbc]
  - @edenapp/types@0.11.0
  - @edenapp/genesis@0.11.0

## 0.10.2

### Patch Changes

- eveshell now scales with interface scale
  - @edenapp/types@0.10.2
  - @edenapp/genesis@0.10.2

## 0.10.1

### Patch Changes

- fix reflect import
- Updated dependencies
  - @edenapp/genesis@0.10.1
  - @edenapp/types@0.10.1

## 0.10.0

### Minor Changes

- Release 0.10.0.
  - Add file picker app with backend manager and overlay UI for capability-based file selection.
  - Extract reusable `@edenapp/files-core` package for shared file explorer primitives.
  - Add file picker API to `@edenapp/tablets`.
  - Add app association manager for resolving capability providers without hardcoding app IDs.
  - Add shared settings support across Eden apps.
  - Add overlay priority system for layered UI elements.
  - Add actionful notifications.
  - Improve PDF viewer with embedded PDF UI, i18n, and unified welcome screen styling.
  - Show minimize control in the app frame.
  - Touch scrolling and hitbox fixes for file picker and files app.

### Patch Changes

- @edenapp/types@0.10.0
- @edenapp/genesis@0.10.0

## 0.9.0

### Minor Changes

- Add on-screen keyboard with text and number layouts, focus autodetection, and shell integration.
- Accessibility fixes across Eden apps, Biome lint cleanup, and flat EdenCSS sidebar/list selection styling.

### Patch Changes

- @edenapp/types@0.9.0
- @edenapp/genesis@0.9.0

## 0.8.0

### Minor Changes

- Release 0.8.0.

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.8.0
  - @edenapp/genesis@0.8.0

## 0.7.3

### Patch Changes

- Pipe app backend stdout and stderr into Eden's main console output.
  - @edenapp/types@0.7.3
  - @edenapp/genesis@0.7.3

## 0.7.2

### Patch Changes

- make tiling layout respect app's window minimum size
  - @edenapp/types@0.7.2
  - @edenapp/genesis@0.7.2

## 0.7.1

### Patch Changes

- add default window mdoe
- Updated dependencies
  - @edenapp/types@0.7.1
  - @edenapp/genesis@0.7.1

## 0.7.0

### Minor Changes

- fileopen using mimetypes, open with, smart layout grid

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.7.0
  - @edenapp/genesis@0.7.0

## 0.6.5

### Patch Changes

- update icons of files and editor app into more consistent ones
  - @edenapp/types@0.6.5
  - @edenapp/genesis@0.6.5

## 0.6.4

### Patch Changes

- fs/resolve command added
  - @edenapp/types@0.6.4
  - @edenapp/genesis@0.6.4

## 0.6.3

### Patch Changes

- submenus in ctx menus and open with... in files app
- Updated dependencies
  - @edenapp/types@0.6.3
  - @edenapp/genesis@0.6.3

## 0.6.2

### Patch Changes

- error while publishing
- Updated dependencies
  - @edenapp/genesis@0.6.2
  - @edenapp/types@0.6.2

## 0.6.1

### Patch Changes

- process metrics are now sorted by process name, not cpu usage
  - @edenapp/types@0.6.1
  - @edenapp/genesis@0.6.1

## 0.6.0

### Minor Changes

- add fs/mv fs/cp
  unify dialogs api through solid-kit
  add process manager app

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.6.0
  - @edenapp/genesis@0.6.0

## 0.5.2

### Patch Changes

- gate view and process endpoints and add "window-only" inejction mode to appframe
- Updated dependencies
  - @edenapp/types@0.5.2
  - @edenapp/genesis@0.5.2

## 0.5.1

### Patch Changes

- make window minimum dimensions configurable with 800x600 enforced floor
  - @edenapp/types@0.5.1
  - @edenapp/genesis@0.5.1

## 0.5.0

### Minor Changes

- major ui refinement

### Patch Changes

- Updated dependencies
  - @edenapp/genesis@0.5.0
  - @edenapp/types@0.5.0

## 0.4.1

### Patch Changes

- fix dependencies
- Updated dependencies
  - @edenapp/genesis@0.4.1
  - @edenapp/types@0.4.1
