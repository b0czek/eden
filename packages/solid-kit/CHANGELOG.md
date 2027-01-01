# @edenapp/solid-kit

## 0.24.0

### Minor Changes

- a02ca81: Add `@edenapp/solid-kit/page-storage`, which keeps the scroll position, search text, and filters of a view while it is unmounted and can open a list at its current row. Files and the file picker use it to return to the same place in a folder after going back or up.

### Patch Changes

- @edenapp/babel@0.24.0
- @edenapp/client@0.24.0

## 0.23.0

### Patch Changes

- Updated dependencies [562b360]
  - @edenapp/client@0.23.0
  - @edenapp/babel@0.23.0

## 0.22.0

### Patch Changes

- Updated dependencies [704cd2a]
  - @edenapp/babel@0.22.0
  - @edenapp/client@0.22.0

## 0.21.1

### Patch Changes

- 22acfd3: Notices can have an `action` that shows a button beside the notice text, such as Reload on a "file changed" condition. The button is disabled while the action runs or while its `disabled` state is true, and a failed action is reported as a notice.
  - @edenapp/babel@0.21.1
  - @edenapp/client@0.21.1

## 0.21.0

### Minor Changes

- 0afa810: Apps can declare global actions in the manifest `actions` field, with a label, icon, default keys, and a `whenStopped` policy that can launch a stopped app. An app handles its actions with `action.handle()`, or `useAction()` in Solid Kit, and sets their availability with `action.setAvailability()`. Apps with `action/read` list every installed app's actions with `action.list()`. Eden adds an `eden/open/<appId>` action for each launcher app, which opens it or brings it to the front.

### Patch Changes

- Updated dependencies [0afa810]
  - @edenapp/client@0.21.0
  - @edenapp/babel@0.21.0

## 0.20.0

### Patch Changes

- @edenapp/babel@0.20.0
- @edenapp/client@0.20.0

## 0.19.0

### Patch Changes

- Updated dependencies [ede6b13]
  - @edenapp/client@0.19.0
  - @edenapp/babel@0.19.0

## 0.18.4

### Patch Changes

- @edenapp/babel@0.18.4
- @edenapp/client@0.18.4

## 0.18.3

### Patch Changes

- @edenapp/babel@0.18.3
- @edenapp/client@0.18.3

## 0.18.2

### Patch Changes

- @edenapp/babel@0.18.2
- @edenapp/client@0.18.2

## 0.18.1

### Patch Changes

- @edenapp/babel@0.18.1
- @edenapp/client@0.18.1

## 0.18.0

### Minor Changes

- 1f8f7b2: Dialogs accept an abort `signal`. When it aborts, the dialog closes as cancelled, or leaves the queue if it is not open yet, so a dialog does not outlive the component that opened it.

### Patch Changes

- 3d8089c: The dialog close button shows an icon instead of a "×" character and is named "Close" for screen readers, localized like the other dialog strings.
  - @edenapp/babel@0.18.0
  - @edenapp/client@0.18.0

## 0.17.2

### Patch Changes

- c7083df: `DateTimeField` type-checks in apps that enable `noImplicitReturns`.
  - @edenapp/babel@0.17.2
  - @edenapp/client@0.17.2

## 0.17.1

### Patch Changes

- c92c8a3: `DateTimeField` opens its steppers in a floating panel under the field, or above it when there is no room, instead of pushing the content below it down. A tap outside, Escape, scrolling, or resizing closes it, and inside another panel these do not close that panel too.
  - @edenapp/babel@0.17.1
  - @edenapp/client@0.17.1

## 0.17.0

### Minor Changes

- 1bef4f3: Apps can let the user choose a date and time by touch with `DateTimeField` from `@edenapp/solid-kit/datetime`: steppers for the day, hour, and minute that repeat while held and stay within the given bounds, labelled in the app's language.
- 7f39f4c: Solid-kit components show their built-in text in the app's `@edenapp/babel` language, with English and Polish included. Apps add languages or change strings under `solidKit` in their own locale files. Dialogs no longer default to English buttons. `NoticeProvider` no longer takes `labels`, `Sidebar` no longer takes `toggleLabels`, and `KeyboardButton` no longer takes `label`.

### Patch Changes

- Updated dependencies [7f39f4c]
  - @edenapp/babel@0.17.0
  - @edenapp/client@0.17.0

## 0.16.0

### Minor Changes

- 72450f6: Apps can show notices inside their window with `NoticeProvider` and `useNotices` from `@edenapp/solid-kit/notices`: failures stay until dismissed, repeated reports are counted, and condition notices last while their cause is true. EdenCSS adds the matching `eden-notice` styles.

### Patch Changes

- @edenapp/client@0.16.0

## 0.15.2

### Patch Changes

- @edenapp/client@0.15.2

## 0.15.1

### Patch Changes

- @edenapp/client@0.15.1

## 0.15.0

### Minor Changes

- 0153e67: Add typed long-running IPC operations with immediate acceptance and guaranteed capacity per app. Apps can observe progress, completion, and failures. Built-in apps display operation progress and status. Solid apps can use `createOperation` and `OperationStatus` for their own UI.
- 37c6acd: Add collapsible EdenCSS sidebars and Solid Kit sidebar components with accessible controls and responsive defaults. Files and Settings let users fold or expand their navigation while preserving their choice during window resizing.

### Patch Changes

- b1eb229: Dialogs let users expand details with Enter without submitting or closing the dialog.
- Updated dependencies [8ab978e]
- Updated dependencies [b1eb229]
- Updated dependencies [41357aa]
- Updated dependencies [7a39b41]
  - @edenapp/client@0.15.0

## 0.14.0

## 0.13.0

## 0.12.1

## 0.12.0

### Patch Changes

- 8c90d1d: Preserve argument omission when custom dialog renderers call `submit()`, allowing forms to submit their current values.
- c5acf54: Add dialog options for disabling passive dismissal and selecting either the `dialog` or `alertdialog` accessibility role, with labelled titles.
- c8075b0: Centralize dependency versions shared by multiple workspace packages in the pnpm catalog and update dependencies to their latest releases.

## 0.11.1

## 0.11.0

## 0.10.2

## 0.10.1

### Patch Changes

- fix reflect import

## 0.10.0

## 0.9.0

## 0.8.0

### Minor Changes

- Release 0.8.0.

## 0.7.3

## 0.7.2

## 0.7.1

## 0.7.0

## 0.6.5

## 0.6.4

## 0.6.3

## 0.6.2

### Patch Changes

- error while publishing

## 0.6.1
