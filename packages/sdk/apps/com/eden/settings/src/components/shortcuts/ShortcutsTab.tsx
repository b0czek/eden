import * as eden from "@edenapp/client";
import type {
  SettingsPanelShortcutsSnapshot,
  ShortcutTrigger,
} from "@edenapp/types";
import {
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { ConfirmationHost, useConfirm } from "../../confirmation";
import { getLocalizedValue, locale, t } from "../../i18n";
import {
  describeTrigger,
  groupShortcuts,
  type ShortcutsData,
  sameTrigger,
} from "./model";
import ShortcutRow from "./ShortcutRow";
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
  const [busy, setBusy] = createSignal(false);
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
    return action ? getLocalizedValue(action.label, locale()) : actionId;
  };
  const overridesDefault = (trigger: ShortcutTrigger) =>
    data()?.bindings.some((entry) =>
      entry.lostDefaults.some(
        (lost) =>
          lost.reason === "overridden" && sameTrigger(lost.trigger, trigger),
      ),
    ) ?? false;
  const triggerName = (trigger: ShortcutTrigger) => {
    const { source, key } = describeTrigger(
      trigger,
      data()?.sources ?? [],
      t("settings.shortcuts.keyboard"),
    );
    return `${source} ${key}`;
  };

  /** Run one edit. Its failure stays on screen until the next edit. */
  async function edit(work: () => Promise<void>) {
    setEditFailure(undefined);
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
          key: triggerName(result.trigger),
          action: labelOf(result.actionId),
          target: labelOf(actionId),
        }),
        confirmLabel: t("settings.shortcuts.replace"),
        tone: "danger",
      });
      if (replace)
        await eden.shortcut.set(result.trigger, actionId, { replace: true });
    });

  async function startCapture(actionId: string) {
    setEditFailure(undefined);
    setCapturing(actionId);
    try {
      await eden.shortcut.capture();
    } catch (error) {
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
    void eden.shortcut.cancelCapture().catch((error) => {
      if (!disposed)
        setEditFailure({
          title: t("settings.shortcuts.captureFailed"),
          detail: detailOf(error),
        });
    });
  }

  const onCaptured = ({ trigger }: { trigger: ShortcutTrigger }) => {
    const actionId = capturing();
    if (actionId === undefined) return;
    setCapturing(undefined);
    void bind(trigger, actionId);
  };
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
    <div class="shortcuts-panel">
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
          when={groups().length > 0}
          fallback={
            <div class="empty-state">{t("settings.shortcuts.empty")}</div>
          }
        >
          <For each={groups()}>
            {(group) => (
              <section class="eden-card eden-card-glass shortcut-group">
                <header class="shortcut-group-header">
                  <Show when={group.owner?.icon}>
                    {(icon) => <img src={icon()} alt="" />}
                  </Show>
                  <h2 class="eden-card-title">
                    {group.owner
                      ? getLocalizedValue(group.owner.name, locale())
                      : t("settings.shortcuts.missingGroup")}
                  </h2>
                </header>
                <ul class="shortcut-rows">
                  <For each={group.rows}>
                    {(row) => (
                      <ShortcutRow
                        row={row}
                        sources={data()?.sources ?? []}
                        overridesDefault={overridesDefault}
                        labelOf={labelOf}
                        capturing={capturing() === row.actionId}
                        busy={busy()}
                        onCapture={() => void startCapture(row.actionId)}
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
                  </For>
                </ul>
              </section>
            )}
          </For>
        </Show>
      </Show>
    </div>
  );
}
