# @edenapp/genesis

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

### Patch Changes

- Updated dependencies [dfc9147]
  - @edenapp/types@0.22.0

## 0.21.1

### Patch Changes

- @edenapp/types@0.21.1

## 0.21.0

### Minor Changes

- 662ba0a: Eden binds keys and other triggers to global actions per machine. A bound key runs its action wherever focus is, and every other key still goes to the focused app. Manifest `defaultKeys` apply unless the machine overrides them. Apps with `shortcut/read` list the bindings with `shortcut.list()`, and apps with `shortcut/manage` change them with `shortcut.set()`, `clear()`, `reset()`, and `capture()`. Genesis validates default keys, and consumers can reserve keys with `shortcuts.reservedKeys`. Users edit bindings in the new Shortcuts panel of Eden Settings.

### Patch Changes

- @edenapp/types@0.21.0

## 0.20.0

### Patch Changes

- @edenapp/types@0.20.0

## 0.19.0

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

### Patch Changes

- acb1347: Apps that take their version from package.json now load at runtime, both from built packages and when mounted for development. App builds now run again when manifest.json or package.json changes.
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

## 0.14.0

### Patch Changes

- Updated dependencies [f878857]
  - @edenapp/types@0.14.0

## 0.13.0

### Minor Changes

- 7ebd35d: Add app-bound DLC manifests, secure `.edenite` packaging and extraction, built-in DLC bundling, unified package installation and removal, transactional host-aware lifecycle handling, host-scoped JavaScript module resource URLs, trusted main-process inventory APIs with package-size details in Settings, optional host file-handler extensions, binary filesystem commands, editor-owned contracts for external language highlighters and custom document codecs, and a built-in HTTP request highlighter DLC.

### Patch Changes

- a3fe6ef: Infer an app manifest's version from its sibling package.json when the manifest omits it, and report a clear validation error when inference is not possible.
- Updated dependencies [7ebd35d]
- Updated dependencies [6128a97]
- Updated dependencies [9bd04f0]
  - @edenapp/types@0.13.0

## 0.12.1

### Patch Changes

- @edenapp/types@0.12.1

## 0.12.0

### Patch Changes

- c7c4e33: Build apps concurrently through Genesis while allowing apps with internally
  parallel builds to opt out using `build.concurrent: false`. Show compact,
  in-place build progress in interactive terminals.
- 01e622b: Declare Jest and Node types in package TypeScript configurations so test globals are available consistently in editors and type checks.
- c8075b0: Centralize dependency versions shared by multiple workspace packages in the pnpm catalog and update dependencies to their latest releases.
- Updated dependencies [41fcd6f]
- Updated dependencies [c7c4e33]
- Updated dependencies [a156ad0]
- Updated dependencies [f2d7979]
- Updated dependencies [14a2705]
- Updated dependencies [656844d]
- Updated dependencies [01e622b]
- Updated dependencies [c8075b0]
  - @edenapp/types@0.12.0

## 0.11.1

### Patch Changes

- Updated dependencies [fa86d1d]
  - @edenapp/types@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [826e23c]
- Updated dependencies [0c50cbc]
  - @edenapp/types@0.11.0

## 0.10.2

### Patch Changes

- @edenapp/types@0.10.2

## 0.10.1

### Patch Changes

- fix reflect import
- Updated dependencies
  - @edenapp/types@0.10.1

## 0.10.0

### Patch Changes

- @edenapp/types@0.10.0

## 0.9.0

### Patch Changes

- @edenapp/types@0.9.0

## 0.8.0

### Minor Changes

- Release 0.8.0.

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.8.0

## 0.7.3

### Patch Changes

- @edenapp/types@0.7.3

## 0.7.2

### Patch Changes

- @edenapp/types@0.7.2

## 0.7.1

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.7.1

## 0.7.0

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.7.0

## 0.6.5

### Patch Changes

- @edenapp/types@0.6.5

## 0.6.4

### Patch Changes

- @edenapp/types@0.6.4

## 0.6.3

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.6.3

## 0.6.2

### Patch Changes

- error while publishing
- Updated dependencies
  - @edenapp/types@0.6.2

## 0.6.1

### Patch Changes

- @edenapp/types@0.6.1

## 0.6.0

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.6.0

## 0.5.2

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.5.2

## 0.5.1

### Patch Changes

- @edenapp/types@0.5.1

## 0.5.0

### Minor Changes

- major ui refinement

### Patch Changes

- Updated dependencies
  - @edenapp/types@0.5.0

## 0.4.1

### Patch Changes

- fix dependencies
- Updated dependencies
  - @edenapp/types@0.4.1
