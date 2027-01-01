# com.eden.installer

## 0.24.0

### Patch Changes

- Updated dependencies [a02ca81]
  - @edenapp/solid-kit@0.24.0
  - @edenapp/babel@0.24.0
  - @edenapp/tablets@0.24.0
  - @edenapp/client@0.24.0

## 0.23.0

### Minor Changes

- 562b360: Rework the Package Installer. It shows the package's own icon and ID, the version change, the app it replaces, and what the package can do on the device in plain English or Polish. It explains why a package cannot be installed and repeats a failed installation. An installation continues when its window closes, and a notification tells the result.

  `package/get-info` returns a `digest`, and `package/install` accepts it to install only the file that was inspected. `package/get-file-icon` returns the icon of a package file that is not installed.

  Manifest descriptions accept locale maps, which Settings and the installer show in the active language. Manifests with a malformed name, version, author, description, permission, or grant are refused when a package is built, inspected, or installed. Packages that are already installed still load, with a warning in the log.

### Patch Changes

- Updated dependencies [562b360]
  - @edenapp/client@0.23.0
  - @edenapp/babel@0.23.0
  - @edenapp/solid-kit@0.23.0
  - @edenapp/tablets@0.23.0

## 0.22.0

### Patch Changes

- Updated dependencies [704cd2a]
  - @edenapp/babel@0.22.0
  - @edenapp/client@0.22.0
  - @edenapp/solid-kit@0.22.0

## 0.21.1

### Patch Changes

- Updated dependencies [22acfd3]
  - @edenapp/solid-kit@0.21.1
  - @edenapp/babel@0.21.1
  - @edenapp/client@0.21.1

## 0.21.0

### Patch Changes

- Updated dependencies [0afa810]
  - @edenapp/client@0.21.0
  - @edenapp/solid-kit@0.21.0
  - @edenapp/babel@0.21.0

## 0.20.0

### Patch Changes

- @edenapp/babel@0.20.0
- @edenapp/solid-kit@0.20.0
- @edenapp/client@0.20.0

## 0.19.0

### Patch Changes

- Updated dependencies [ede6b13]
  - @edenapp/client@0.19.0
  - @edenapp/babel@0.19.0
  - @edenapp/solid-kit@0.19.0

## 0.18.4

### Patch Changes

- @edenapp/babel@0.18.4
- @edenapp/solid-kit@0.18.4
- @edenapp/client@0.18.4

## 0.18.3

### Patch Changes

- @edenapp/babel@0.18.3
- @edenapp/client@0.18.3
- @edenapp/solid-kit@0.18.3

## 0.18.2

### Patch Changes

- @edenapp/babel@0.18.2
- @edenapp/client@0.18.2
- @edenapp/solid-kit@0.18.2

## 0.18.1

### Patch Changes

- @edenapp/babel@0.18.1
- @edenapp/client@0.18.1
- @edenapp/solid-kit@0.18.1

## 0.18.0

### Patch Changes

- Updated dependencies [3d8089c]
- Updated dependencies [1f8f7b2]
  - @edenapp/solid-kit@0.18.0
  - @edenapp/babel@0.18.0
  - @edenapp/client@0.18.0

## 0.17.2

### Patch Changes

- Updated dependencies [c7083df]
  - @edenapp/solid-kit@0.17.2
  - @edenapp/babel@0.17.2
  - @edenapp/client@0.17.2

## 0.17.1

### Patch Changes

- Updated dependencies [c92c8a3]
  - @edenapp/solid-kit@0.17.1
  - @edenapp/babel@0.17.1
  - @edenapp/client@0.17.1

## 0.17.0

### Patch Changes

- Updated dependencies [1bef4f3]
- Updated dependencies [7f39f4c]
  - @edenapp/solid-kit@0.17.0
  - @edenapp/babel@0.17.0
  - @edenapp/client@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [72450f6]
  - @edenapp/solid-kit@0.16.0
  - @edenapp/babel@0.16.0
  - @edenapp/client@0.16.0

## 0.15.2

### Patch Changes

- @edenapp/babel@0.15.2
- @edenapp/solid-kit@0.15.2
- @edenapp/client@0.15.2

## 0.15.1

### Patch Changes

- @edenapp/babel@0.15.1
- @edenapp/client@0.15.1
- @edenapp/solid-kit@0.15.1

## 0.15.0

### Patch Changes

- Updated dependencies [b1eb229]
- Updated dependencies [8ab978e]
- Updated dependencies [b1eb229]
- Updated dependencies [41357aa]
- Updated dependencies [0153e67]
- Updated dependencies [7a39b41]
- Updated dependencies [37c6acd]
- Updated dependencies [b1eb229]
  - @edenapp/babel@0.15.0
  - @edenapp/client@0.15.0
  - @edenapp/solid-kit@0.15.0

## 1.0.1

### Patch Changes

- fix reflect import
