import * as eden from "@edenapp/client";
import type {
  SettingsPanelShortcutsSnapshot,
  ShortcutCaptureEndReason,
  ShortcutCaptureResult,
  ShortcutTrigger,
} from "@edenapp/types";
import { FiSearch, FiX } from "solid-icons/fi";
import {
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  Show,
  untrack,
} from "solid-js";
import { ConfirmationHost, useConfirm } from "../../confirmation";
import { getLocalizedValue, locale, t } from "../../i18n";
import {
  filterGroups,
  groupShortcuts,
  opensApp,
  SHELL_OWNER,
  type ShortcutGroup,
  type ShortcutsData,
  sameTrigger,
} from "./model";
import ShortcutEditor from "./ShortcutEditor";
import { describe, triggerName } from "./ShortcutKey";
import ShortcutList from "./ShortcutList";
import "./ShortcutsTab.css";

interface Failure {
  title: string;
  detail: string;
}

const detailOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export default function ShortcutsTab(_props: {
  panel: SettingsPanelShortcutsSnapshot;
}) {
  return (
    <ConfirmationHost>
      <ShortcutsEditor />
    </ConfirmationHost>
  );
}

/** Settings is the only editor of bindings. It follows `shortcut/changed`. */
function ShortcutsEditor() {
  const confirm = useConfirm();
  const [data, setData] = createSignal<ShortcutsData>();
  const [loadFailure, setLoadFailure] = createSignal<Failure>();
  const [editFailure, setEditFailure] = createSignal<Failure>();
  const [capturing, setCapturing] = createSignal<string>();
  const [captureEnded, setCaptureEnded] =
    createSignal<ShortcutCaptureEndReason>();
  const [busy, setBusy] = createSignal(false);
  /** The action whose editor is open. */
  const [selected, setSelected] = createSignal<string>();
  const [query, setQuery] = createSignal("");
  let disposed = false;
  let generation = 0;

  /** Read the actions, bindings, and sources again. The latest read wins. */
  async function load() {
    const current = ++generation;
    try {
      const [actions, bindings, sources] = await Promise.all([
        eden.action.list(),
        eden.shortcut.list(),
        eden.shortcut.sources(),
      ]);
      if (disposed || current !== generation) return;
      setData({ actions, bindings, sources });
      setLoadFailure(undefined);
    } catch (error) {
      if (disposed || current !== generation) return;
      setLoadFailure({
        title: t("settings.shortcuts.loadFailed"),
        detail: detailOf(error),
      });
    }
  }

  const groups = createMemo(() => {
    const current = data();
    return current ? groupShortcuts(current) : [];
  });
  const labelOf = (actionId: string) => {
    const action = data()?.actions.find((entry) => entry.id === actionId);
    if (!action) return actionId;
    const label = getLocalizedValue(action.label, locale());
    // A shell action is labelled with the app that it opens.
    return opensApp(actionId)
      ? t("settings.shortcuts.openApp", { app: label })
      : label;
  };
  const groupName = (group: ShortcutGroup) =>
    group.ownerId === SHELL_OWNER &&
    group.rows.every((row) => opensApp(row.actionId))
      ? t("settings.shortcuts.openApps")
      : group.owner
        ? getLocalizedValue(group.owner.name, locale())
        : t("settings.shortcuts.missingGroup");
  const sources = () => data()?.sources ?? [];
  const shown = createMemo(() =>
    filterGroups(groups(), query(), {
      group: groupName,
      row: (row) => [
        labelOf(row.actionId),
        ...row.entry.bindings.map(
          (binding) => describe(binding.trigger, sources()).key,
        ),
      ],
    }),
  );
  /** The open editor's row and group, while its action is still listed. */
  const editing = createMemo(() => {
    const actionId = selected();
    for (const group of groups()) {
      const row = group.rows.find((entry) => entry.actionId === actionId);
      if (row) return { row, group };
    }
    return undefined;
  });
  const overridesDefault = (trigger: ShortcutTrigger) =>
    data()?.bindings.some((entry) =>
      entry.lostDefaults.some(
        (lost) =>
          lost.reason === "overridden" && sameTrigger(lost.trigger, trigger),
      ),
    ) ?? false;

  /** Run one edit. Its failure stays on screen until the next edit. */
  async function edit(work: () => Promise<void>) {
    setEditFailure(undefined);
    setCaptureEnded(undefined);
    setBusy(true);
    try {
      await work();
    } catch (error) {
      if (!disposed)
        setEditFailure({
          title: t("settings.shortcuts.editFailed"),
          detail: detailOf(error),
        });
    } finally {
      if (!disposed) setBusy(false);
    }
  }

  const bind = (trigger: ShortcutTrigger, actionId: string) =>
    edit(async () => {
      const result = await eden.shortcut.set(trigger, actionId);
      if (result.status !== "conflict") return;
      const replace = await confirm({
        title: t("settings.shortcuts.conflictTitle"),
        message: t("settings.shortcuts.conflictMessage", {
          key: triggerName(result.trigger, sources()),
          action: labelOf(result.actionId),
          target: labelOf(actionId),
        }),
        confirmLabel: t("settings.shortcuts.replace"),
        tone: "danger",
      });
      if (replace)
        await eden.shortcut.set(result.trigger, actionId, { replace: true });
    });

  /** The capture that Eden runs for this panel, as Eden named it. */
  let captureId: string | undefined;
  /** Results that came before the capture command answered. */
  let early: ShortcutCaptureResult[] = [];
  let starting = false;

  async function startCapture(actionId: string) {
    setEditFailure(undefined);
    setCaptureEnded(undefined);
    setCapturing(actionId);
    captureId = undefined;
    early = [];
    starting = true;
    try {
      const started = await eden.shortcut.capture();
      starting = false;
      if (disposed || capturing() !== actionId) return;
      captureId = started.captureId;
      const waiting = early;
      early = [];
      for (const result of waiting) onCaptured(result);
    } catch (error) {
      starting = false;
      if (disposed || capturing() !== actionId) return;
      setCapturing(undefined);
      setEditFailure({
        title: t("settings.shortcuts.captureFailed"),
        detail: detailOf(error),
      });
    }
  }

  function cancelCapture() {
    if (capturing() === undefined) return;
    setCapturing(undefined);
    captureId = undefined;
    void eden.shortcut.cancelCapture().catch((error) => {
      if (!disposed)
        setEditFailure({
          title: t("settings.shortcuts.captureFailed"),
          detail: detailOf(error),
        });
    });
  }

  /** Eden ends every capture with a press or with the reason it stopped. */
  function onCaptured(result: ShortcutCaptureResult) {
    if (starting) {
      early.push(result);
      return;
    }
    const actionId = capturing();
    if (actionId === undefined || result.captureId !== captureId) return;
    captureId = undefined;
    setCapturing(undefined);
    if ("cancelled" in result) setCaptureEnded(result.reason);
    else void bind(result.trigger, actionId);
  }

  /** The list's scroll position while an editor covers it. */
  let listScroll = 0;
  let scroller: HTMLDivElement | undefined;

  function openEditor(actionId: string) {
    listScroll = scroller?.scrollTop ?? 0;
    setCaptureEnded(undefined);
    setSelected(actionId);
    if (scroller) scroller.scrollTop = 0;
  }

  function closeEditor() {
    cancelCapture();
    setCaptureEnded(undefined);
    setSelected(undefined);
    if (scroller) scroller.scrollTop = listScroll;
  }

  // An editor whose action left the lists closes like Back, so its capture
  // ends and the same ID returning later does not reopen it.
  createEffect(() => {
    if (selected() !== undefined && data() && !editing()) untrack(closeEditor);
  });

  const onChanged = () => void load();
  // Escape is reserved, so it reaches the panel and cancels a capture.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && capturing() !== undefined) cancelCapture();
  };

  onMount(() => {
    void eden.shortcut.subscribe("changed", onChanged);
    void eden.shortcut.subscribe("captured", onCaptured);
    document.addEventListener("keydown", onKeyDown);
    void load();
  });
  onCleanup(() => {
    cancelCapture();
    disposed = true;
    eden.shortcut.unsubscribe("changed", onChanged);
    eden.shortcut.unsubscribe("captured", onCaptured);
    document.removeEventListener("keydown", onKeyDown);
  });

  const FailureNotice = (failure: Failure) => (
    <div class="operation-error" role="alert">
      {failure.title}
      <p class="operation-error-detail">{failure.detail}</p>
    </div>
  );

  return (
    <div class="settings-list shortcuts-panel" ref={scroller}>
      <Show when={loadFailure()}>
        {(failure) => (
          <div class="shortcuts-load-failure">
            {FailureNotice(failure())}
            <button
              type="button"
              class="eden-btn eden-btn-primary"
              onClick={() => void load()}
            >
              {t("settings.retry")}
            </button>
          </div>
        )}
      </Show>
      <Show when={editFailure()}>{(failure) => FailureNotice(failure())}</Show>
      <Show
        when={data()}
        fallback={
          <Show when={!loadFailure()}>
            <output class="loading" aria-live="polite">
              <span class="loading-spinner" aria-hidden="true" />
              {t("common.loading")}
            </output>
          </Show>
        }
      >
        <Show
          when={editing()}
          fallback={
            <Show
              when={groups().length > 0}
              fallback={
                <div class="empty-state">{t("settings.shortcuts.empty")}</div>
              }
            >
              <label class="shortcut-filter">
                <FiSearch class="shortcut-filter-icon" aria-hidden="true" />
                <input
                  type="search"
                  class="eden-input"
                  placeholder={t("settings.shortcuts.filter")}
                  aria-label={t("settings.shortcuts.filter")}
                  value={query()}
                  onInput={(event) => setQuery(event.currentTarget.value)}
                />
                <Show when={query()}>
                  <button
                    type="button"
                    class="eden-btn eden-btn-ghost eden-btn-square shortcut-filter-clear"
                    aria-label={t("settings.shortcuts.clearFilter")}
                    onClick={() => setQuery("")}
                  >
                    <FiX />
                  </button>
                </Show>
              </label>
              <Show
                when={shown().length > 0}
                fallback={
                  <p class="shortcut-muted shortcut-no-match">
                    {t("settings.shortcuts.noMatch")}
                  </p>
                }
              >
                <ShortcutList
                  groups={shown()}
                  sources={sources()}
                  groupName={groupName}
                  labelOf={labelOf}
                  onOpen={openEditor}
                />
              </Show>
            </Show>
          }
        >
          {(current) => (
            <ShortcutEditor
              row={current().row}
              label={labelOf(current().row.actionId)}
              groupName={groupName(current().group)}
              sources={sources()}
              overridesDefault={overridesDefault}
              labelOf={labelOf}
              capturing={capturing() === current().row.actionId}
              captureEnded={captureEnded()}
              busy={busy()}
              onBack={closeEditor}
              onCapture={() => void startCapture(current().row.actionId)}
              onCancelCapture={cancelCapture}
              onClear={(trigger) =>
                void edit(async () => {
                  await eden.shortcut.clear(trigger);
                })
              }
              onReset={(trigger) =>
                void edit(async () => {
                  await eden.shortcut.reset(trigger);
                })
              }
            />
          )}
        </Show>
      </Show>
    </div>
  );
}
