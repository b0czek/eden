---
"@edenapp/scripts": patch
---

Hot-reloaded and standalone dev servers now listen on their assigned ports when the project uses pnpm or yarn. Before, pnpm passed a `--` separator to the dev script, so Vite ignored `--port` and `--strictPort` and an app view could load the frontend of a different app.
