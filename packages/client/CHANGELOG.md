# @edenapp/client

## 0.24.0

### Patch Changes

- @edenapp/types@0.24.0

## 0.23.0

### Minor Changes

- 562b360: Rework the Package Installer. It shows the package's own icon and ID, the version change, the app it replaces, and what the package can do on the device in plain English or Polish. It explains why a package cannot be installed and repeats a failed installation. An installation continues when its window closes, and a notification tells the result.

  `package/get-info` returns a `digest`, and `package/install` accepts it to install only the file that was inspected. `package/get-file-icon` returns the icon of a package file that is not installed.

  Manifest descriptions accept locale maps, which Settings and the installer show in the active language. Manifests with a malformed name, version, author, description, permission, or grant are refused when a package is built, inspected, or installed. Packages that are already installed still load, with a warning in the log.

### Patch Changes

- Updated dependencies [562b360]
- Updated dependencies [cc0816c]
- Updated dependencies [151648f]
  - @edenapp/types@0.23.0

## 0.22.0

### Minor Changes

- 704cd2a: `@edenapp/babel` includes the shared `common.*` labels instead of loading them from the system, so they are available without a host, fall back to English, and can be replaced by an app's own `common.*` translations. Import them from `@edenapp/babel/common`. The `i18n/get-common` command and `loadCommonTranslations` are removed: rebuild apps that use an older `@edenapp/babel`.

### Patch Changes

- Updated dependencies [dfc9147]
  - @edenapp/types@0.22.0

## 0.21.1

### Patch Changes

- @edenapp/types@0.21.1

## 0.21.0

### Minor Changes

- 0afa810: Apps can declare global actions in the manifest `actions` field, with a label, icon, default keys, and a `whenStopped` policy that can launch a stopped app. An app handles its actions with `action.handle()`, or `useAction()` in Solid Kit, and sets their availability with `action.setAvailability()`. Apps with `action/read` list every installed app's actions with `action.list()`. Eden adds an `eden/open/<appId>` action for each launcher app, which opens it or brings it to the front.

### Patch Changes

- @edenapp/types@0.21.0

## 0.20.0

### Patch Changes

- @edenapp/types@0.20.0

## 0.19.0

### Minor Changes

- ede6b13: Add `fs.streamUrl(handle)`, which returns an `eden-file:` URL for a file handle opened for reading. App views can use the URL in media elements or `fetch()` to stream and seek large files with HTTP range requests, without loading the complete file. The response declares the media type from the file extension, or from the file content when the extension is unknown. The URL works only in the view that requested it and stops working when the handle closes. DLC resource URLs also answer range requests.

### Patch Changes

- Updated dependencies [ede6b13]
  - @edenapp/types@0.19.0

## 0.18.4

### Patch Changes

- @edenapp/types@0.18.4

## 0.18.3

### Patch Changes

- Updated dependencies [023c2fb]
  - @edenapp/types@0.18.3

## 0.18.2

### Patch Changes

- Updated dependencies [96a9d9f]
  - @edenapp/types@0.18.2

## 0.18.1

### Patch Changes

- Updated dependencies [e3104fe]
  - @edenapp/types@0.18.1

## 0.18.0

### Patch Changes

- Updated dependencies [63565aa]
- Updated dependencies [06a6585]
- Updated dependencies [fe6dff9]
- Updated dependencies [d892473]
- Updated dependencies [92092e9]
- Updated dependencies [8ea5a7c]
  - @edenapp/types@0.18.0

## 0.17.2

### Patch Changes

- @edenapp/types@0.17.2

## 0.17.1

### Patch Changes

- @edenapp/types@0.17.1

## 0.17.0

### Patch Changes

- @edenapp/types@0.17.0

## 0.16.0

### Patch Changes

- @edenapp/types@0.16.0

## 0.15.2

### Patch Changes

- @edenapp/types@0.15.2

## 0.15.1

### Patch Changes

- Updated dependencies [7d204e5]
  - @edenapp/types@0.15.1

## 0.15.0

### Minor Changes

- 8ab978e: Add `@edenapp/client` with generated, typed system commands and event subscriptions for frontend and backend apps, including positional required arguments, optional settings, and operation controls.
- b1eb229: Add a recoverable Trash for Home. Apps can move items to Trash, list the items the user can access, restore them to the original or another location, delete them permanently, and subscribe to Trash changes. Volumes report whether they support Trash. Files shows Trash in the sidebar with restore and permanent-delete controls.
- 41357aa: Support local, removable, and mounted network volumes that the consumer registers. Files and the file picker let users change between volumes, show Home and drive-type icons, keep read-only volumes read-only, and handle disconnected drives. Home addresses stay the same across accounts, and the consumer can restrict access to shared or overlapping folders.

  Files can safely remove drives through an OS operation that the consumer supplies. Safe removal requires a permission. It finishes running file operations, waits for open file handles to close, and tells the user when the drive can be unplugged. Volumes on the same physical device are removed together. Apps can keep file handles open across operations, and Eden closes them when their owner exits.

  `fs.lstat` inspects symbolic links without following them. `fs.delete` and `fs.move` act on the symbolic link itself, and copies keep the original link targets. A failed overwrite restores the destination, and a move across filesystems keeps the copied files if Eden cannot delete the source.

  **Breaking:** File commands that take one address now take a `location` property with the volume and path. Raw picker selections return `locations[]`, and single-selection picker helpers return the first selected location.

- 7a39b41: Add stream commands, which send results to the calling app while their work continues. Generated client methods return a stream that apps read with `for await`, with backpressure and cancellation. Eden stops a stream when its view or backend closes, or when its view reloads.

### Patch Changes

- Updated dependencies [39e850b]
- Updated dependencies [2b43225]
- Updated dependencies [b1eb229]
- Updated dependencies [41357aa]
- Updated dependencies [11c0e4a]
- Updated dependencies [0153e67]
- Updated dependencies [7a39b41]
- Updated dependencies [2484d8a]
- Updated dependencies [80295f7]
  - @edenapp/types@0.15.0
