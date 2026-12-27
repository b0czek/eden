---
"com.eden.installer": minor
"com.eden.settings": patch
"@edenapp/sdk": minor
"@edenapp/genesis": minor
"@edenapp/client": minor
"@edenapp/types": minor
---

Rework the Package Installer. It shows the package's own icon, the version change, and what the package can do on the device in plain English or Polish, explains why a package cannot be installed, and repeats a failed installation. An installation continues when its window closes, and a notification tells the result.

Manifest descriptions accept locale maps, which Settings and the installer show in the active language. `package/get-file-icon` returns the icon of a package file that is not installed.
