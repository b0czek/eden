# @edenapp/solid-kit

High-level SolidJS UI utilities for Eden renderer apps.

## Language

Solid-kit components have built-in text, such as the Cancel button of a dialog
and the names of icon buttons. They show it in the app's language: the locale
of the app's `setupI18n` from `@edenapp/babel/solid` (see
[Translate an app](../../docs/localizing-apps.md)). Without it, they show
English.

Solid-kit includes English and Polish. A regional locale such as `pl-PL` uses
its language. To add a language or change a string, put it under `solidKit` in
the app's locale files. Strings the app leaves out use solid-kit's own, then
English. `SolidKitTranslations` from `@edenapp/solid-kit/locale` lists the
keys:

```ts
export const de = {
  solidKit: {
    dialogs: { cancel: "Abbrechen" },
    notices: { showMore: "{count} weitere" },
  },
  notes: { welcome: "Willkommen" },
} as const;
```

Dialogs still take `okLabel`, `confirmLabel`, and `cancelLabel` for text that
belongs to one dialog, such as "Delete".

## Sidebars

`@edenapp/solid-kit/sidebar` wraps EdenCSS sidebar classes with Solid components.
EdenCSS supplies the styles; the components manage folding, accessible controls,
and navigation markup. Eden apps already receive the stylesheet automatically.

```tsx
import { Sidebar, SidebarItem, SidebarSection } from "@edenapp/solid-kit/sidebar";
import { FiHome } from "solid-icons/fi";

<Sidebar
  label="Navigation"
  heading="Places"
  size="compact"
>
  <SidebarSection>
    <SidebarItem
      icon={<FiHome />}
      label="Home"
      selected={currentPage() === "home"}
      aria-current={currentPage() === "home" ? "page" : undefined}
      onClick={() => setCurrentPage("home")}
    />
  </SidebarSection>
</Sidebar>
```

Pass the sidebar and item labels from your app. The fold button has a
[built-in name](#language). Items retain their accessible names and
tooltips when folded. `SidebarSection` accepts an optional `title`;
`SidebarDivider` separates sections. `SidebarItem` supports `description`,
`disabled`, and an optional `action` containing a `SidebarItemAction`. Action
buttons show an ellipsis when expanded and a corner dot when folded; supply
their accessible label and click handler in the app.

Use the optional `footer` slot for activity or controls that should stay visible
while the navigation list scrolls. It inherits the sidebar's folded styling.

Sidebars automatically fold at viewport widths of 760px or less until the user
toggles them. A deliberate choice lasts for the component's lifetime, including
window resizes. Set `collapseBelow={0}` to disable the responsive default or
`defaultCollapsed` to choose an initial state. For app-managed state, pass
`collapsed` and `onCollapsedChange`. Sizes are `default` (280px), `compact`
(240px), and `wide` (320px); all fold to a 72px icon rail. Standard DOM attributes,
event handlers, `class`, and `classList` remain available.

## Remember the state of a view

`@edenapp/solid-kit/page-storage` keeps the scroll position, search text, and
filters of a view while the view is unmounted. Put `PageStorage` once above the
code that switches the views:

```tsx
import { PageStorage } from "@edenapp/solid-kit/page-storage";

<PageStorage>
  <App />
</PageStorage>
```

The state stays in memory and is gone when `PageStorage` unmounts or the app
closes. The helpers below throw an error outside `PageStorage`.

A key names each remembered item. `PageStorageScope` adds an ID to all keys
below it. Use it when the same view shows different things. Another ID starts
fresh, and the earlier ID gets its state back:

```tsx
<PageStorageScope id={project().id}>
  <ToolsView />
</PageStorageScope>
```

Two mounted lists must not use the same key in the same scope. In development,
this logs a warning. A list and a signal can share a key. `PageStorage` keeps
the 200 entries that changed last, and always the entries in use.

### Scroll position

Set `rememberScroll` as the `ref` of the element that scrolls:

```tsx
<div class="tools" ref={rememberScroll("tools")}>
  <For each={tools()}>{(tool) => <ToolRow tool={tool} />}</For>
</div>
```

The list opens at its saved vertical position, or at its end when it is now
shorter. When rows load later, it waits until they fill the list and do not
change for one frame. Rows that are added after that do not move it. The wait
also ends when the user touches the screen, turns the wheel, or types.

When one mounted list shows different content, pass the key as a function, such
as `rememberScroll(() => folder().path)`. Change the key before the rows, or in
the same `batch`.

### Open at the current row

Pass the ID of the current row as `current`, and mark the row with
`aria-current` or `aria-selected="true"`:

```tsx
<div ref={rememberScroll("offsets", { current: () => activeOffset()?.id })}>
```

The list opens at its saved position. If nothing is saved, or another row
became current after the user last scrolled, the list shows the current row. It
moves only when that row is out of view, and then puts the row in the centre.
Set `current` before the rows load. A later change does not move an open list.

### Virtualized lists

A virtualized list needs its offset before it has rows. Read it with
`savedScrollTop`, with the same key and options as `rememberScroll`:

```tsx
const virtualizer = createVirtualizer({
  get count() {
    return lines().length;
  },
  estimateSize: () => ROW_HEIGHT,
  getScrollElement: () => list,
  initialOffset:
    savedScrollTop("lines", { current: activeLine }) ??
    (activeLine() ?? 0) * ROW_HEIGHT,
});
const remember = rememberScroll("lines", { current: activeLine });

<div ref={(element) => { list = element; remember(element); }}>
```

### Search text and filters

`createRememberedSignal` is a signal that keeps its value. It takes its type
from the initial value:

```tsx
const [search, setSearch] = createRememberedSignal("search", "");
```

## Operation progress

Create an observer in your component, submit work through `run`, and render its
pending state and snapshots. `run` returns the typed completion result; thrown
failures can be displayed by your app's error UI. It stops observing when the
component is disposed while accepted work continues in Eden.

```tsx
import { fs } from "@edenapp/client";
import { createOperation, OperationStatus } from "@edenapp/solid-kit";
import { Show } from "solid-js";

function CopyButton() {
  const copy = createOperation();
  const startCopy = async () => {
    try {
      await copy.run(() => fs.cp(
        { volume: "home", path: "/report.pdf" },
        { volume: "home", path: "/backup/report.pdf" },
      ));
    } catch (error) {
      // Display the error in the app's UI.
    }
  };
  return <>
    <button class="eden-btn" disabled={copy.pending()} onClick={startCopy}>
      Copy report
    </button>
    <Show when={copy.pending()}>
      <OperationStatus label="Copying report…" snapshot={copy.snapshot()} />
    </Show>
  </>;
}
```

`OperationStatus` uses EdenCSS and shows a percentage when progress includes a
positive total, or a spinner otherwise. Pass a localized `description` to show
the current stage or formatted quantities. Progress reports contain raw numbers
and units so apps can format transferred bytes as KB, MB, GB, or TB.

For cancellable operations (`snapshot().cancellable`), call `cancel()` to request
a stop. `run()` remains pending until cleanup finishes, then rejects with an
`AbortError` when cancelled. Filesystem copies remove incomplete destinations and
restore overwritten files before reaching the `cancelled` status.

## Notices

`@edenapp/solid-kit/notices` shows notices inside the app window, at the top
centre below the app frame. Use them for failures of actions that the user
started in the app, and for problems that the app observes. Use the toaster
(`notification` from `@edenapp/tablets`) for failures that are not owned by
one app.

Wrap the app in `NoticeProvider`. Its buttons have
[built-in text](#language):

```tsx
import { NoticeProvider, useNotices } from "@edenapp/solid-kit/notices";

<NoticeProvider>
  <App />
</NoticeProvider>
```

Report notices with `useNotices()`:

```tsx
const notices = useNotices();

// A failure of an action. It stays until the user dismisses it.
notices.report({
  severity: "danger",
  title: t("offsets.writeFailed"),
  detail: reason,
  key: "offset:G54:X",
});

// Run an action. When it throws, the error is logged and reported.
const file = await notices.attempt(() => openFile(path), {
  title: t("program.openFailed"),
});

// A problem that lasts while the condition is true. Call it in a component
// body, not after an `await` or in an event handler.
notices.condition(() => !connected(), {
  severity: "warning",
  title: t("connection.lost"),
});

// A notice with one action button.
notices.condition(fileChanged, {
  severity: "info",
  title: t("program.changedOnDisk"),
  action: { label: t("program.reload"), run: reload, disabled: busy },
});
```

Severities match notification types: `danger`, `warning`, `info`, and
`success`. Danger and warning notices stay until the user dismisses them; info
and success notices hide after four seconds. A report with the `key` of a shown
notice replaces it in place and shows a count. Notices are listed most severe first;
within a severity, condition notices come first. Condition notices have no
dismiss button and clear when their condition is false or their owner is
disposed. Event reports and condition notices can have an `action`, which
shows a button with its label. The button is disabled while `disabled` is true
and while the promise that `run` returns is pending. When `run` fails, the
error is logged and reported as a danger notice titled `failureTitle` (the
label when it is not set); a repeated failure updates that notice. Three notices are visible
at a time; a button shows the others.
Screen readers announce danger notices immediately and other notices politely.

## Date and time fields

`@edenapp/solid-kit/datetime` lets the user choose a date and time by touch.
`DateTimeField` shows its value on a button. The button opens a floating panel
with steppers for the day, hour, and minute. Hold a stepper to repeat it. Minutes move in steps of
`minuteStep` (5 by default), and the field stays between `min` and `max`. A tap
outside the panel, Escape, scrolling, or resizing closes it. Inside another
panel, such as a filter popover, these close only the field's panel.

```tsx
import { DateTimeField } from "@edenapp/solid-kit/datetime";
import { t } from "./i18n";

<DateTimeField
  label={t("logs.from")}
  value={from()}
  onChange={setFrom}
  placeholder={t("logs.anyTime")}
  max={new Date()}
/>
```

The field formats its value and shows its text in the
[app's language](#language).

The field's styles are part of this entry point, not EdenCSS, so only apps that
import it load them. The root `@edenapp/solid-kit` entry does not export it.

## Dialogs

`@edenapp/solid-kit/dialogs` provides local, in-renderer dialogs with a tiny promise API.

```ts
import { createDialogs, DialogHost } from "@edenapp/solid-kit/dialogs";

const dialogs = createDialogs();

// In app root JSX:
// <DialogHost dialogs={dialogs} />

const confirmed = await dialogs.confirm({
  title: "Delete",
  message: "Delete this file?",
  tone: "danger",
});
```

Dialog text wraps at spaces. A word wider than the dialog, such as a long hash,
breaks inside the word instead of overflowing.

Pass `signal` to tie a dialog to the code that opened it.
When the signal aborts, the dialog closes as cancelled. A queued dialog is
removed and does not open. A dialog opened with an aborted signal does not
open and resolves as cancelled. Abort the signal when the component that asked
goes away, so the operator does not answer a question about something that is
no longer there:

```ts
const owner = new AbortController();
onCleanup(() => owner.abort());

const confirmed = await dialogs.confirm({
  title: "Remove device",
  signal: owner.signal,
});
```

Declarative forms are available so app code stays classless/markup-light.

```ts
import { createDialogs, field } from "@edenapp/solid-kit/dialogs";

const dialogs = createDialogs();

const result = await dialogs.form({
  title: "New Contact",
  confirmLabel: "Save",
  fields: [
    field.text("firstName", "First Name", { required: true, autofocus: true }),
    field.text("lastName", "Last Name", { required: true }),
    field.email("email", "Email"),
  ] as const,
});

// result -> { firstName: string; lastName: string; email: string } | null
```
