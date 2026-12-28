---
"@edenapp/sdk": minor
---

**Breaking for app authors:** each local app now runs at its own `eden-app://` address, which serves only the files in its package folder. App windows cannot read other files on the device or the packages of other apps, except through Eden commands. Load package files with relative URLs. Paths that start with `/`, `file:` URLs, links that lead out of the package, and package pages in new windows do not work.

App windows cannot use the camera, the microphone, location, clipboard reading, and other browser permissions. They can still use the network, copy to the clipboard, and show fullscreen content.

Web storage now belongs to one app. At the first start, Eden copies the `localStorage` values whose key starts with the app's ID. Other `localStorage` values, IndexedDB databases, and caches that apps kept in the shared storage do not move.
