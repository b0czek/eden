---
"@edenapp/sdk": minor
"@edenapp/client": minor
"@edenapp/solid-kit": minor
---

Apps can declare global actions in the manifest `actions` field, with a label, description, icon, default keys, and a `whenStopped` policy. Eden validates the declarations, and apps with the `action/read` permission list every installed app's actions with `action.list()`. An app handles its own actions from its frontend or backend with `action.handle()`, or `useAction()` in Solid Kit, and sets their availability with `action.setAvailability()`. Eden sends each press and release to the owner, starts a stopped owner when `whenStopped` is `"launch"`, and shows a warning toast when an action cannot run. Eden also lists a shell action `eden/open/<appId>` for each app in the launcher, which opens the app or brings it to the front.
