---
"com.eden.installer": minor
"com.eden.settings": patch
"@edenapp/sdk": minor
"@edenapp/genesis": minor
"@edenapp/client": minor
"@edenapp/types": minor
---

Rework the Package Installer. It shows the package's own icon and ID, the version change, the app it replaces, and what the package can do on the device in plain English or Polish. It explains why a package cannot be installed and repeats a failed installation. An installation continues when its window closes, and a notification tells the result.

`package/get-info` returns a `digest`, and `package/install` accepts it to install only the file that was inspected. `package/get-file-icon` returns the icon of a package file that is not installed.

Manifest descriptions accept locale maps, which Settings and the installer show in the active language. Manifests with a malformed name, version, author, description, permission, or grant are refused when a package is built, inspected, or installed. Packages that are already installed still load, with a warning in the log.
