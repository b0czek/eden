import type {
  InputSource,
  ShortcutBinding,
  ShortcutLostDefault,
  ShortcutTrigger,
} from "@edenapp/types";
import { FiPlus, FiRotateCcw, FiX } from "solid-icons/fi";
import { For, Show } from "solid-js";
import { getLocalizedValue, locale, t } from "../../i18n";
import { describeTrigger, type ShortcutRowModel } from "./model";

export interface ShortcutRowProps {
  row: ShortcutRowModel;
  sources: InputSource[];
  /** Whether each trigger is a default that this binding overrides. */
  overridesDefault: (trigger: ShortcutTrigger) => boolean;
  labelOf: (actionId: string) => string;
  capturing: boolean;
  busy: boolean;
  onCapture: () => void;
  onCancelCapture: () => void;
  onClear: (trigger: ShortcutTrigger) => void;
  onReset: (trigger: ShortcutTrigger) => void;
}

export default function ShortcutRow(props: ShortcutRowProps) {
  const label = () =>
    props.row.action
      ? getLocalizedValue(props.row.action.label, locale())
      : props.row.actionId;
  const describe = (trigger: ShortcutTrigger) =>
    describeTrigger(trigger, props.sources, t("settings.shortcuts.keyboard"));
  const name = (trigger: ShortcutTrigger) => {
    const { source, key } = describe(trigger);
    return `${source} ${key}`;
  };

  const Trigger = (trigger: ShortcutTrigger) => (
    <span class="shortcut-trigger">
      <span class="shortcut-trigger-source">{describe(trigger).source}</span>
      <kbd>{describe(trigger).key}</kbd>
    </span>
  );

  const Binding = (binding: ShortcutBinding) => (
    <li class="shortcut-binding">
      {Trigger(binding.trigger)}
      <Show when={binding.offline}>
        <span class="eden-badge eden-badge-warning">
          {t("settings.shortcuts.offline")}
        </span>
      </Show>
      <Show
        when={
          binding.origin === "override" &&
          props.overridesDefault(binding.trigger)
        }
      >
        <button
          type="button"
          class="eden-btn eden-btn-ghost eden-btn-square"
          aria-label={t("settings.shortcuts.reset", {
            key: name(binding.trigger),
          })}
          title={t("settings.shortcuts.resetHint")}
          disabled={props.busy}
          onClick={() => props.onReset(binding.trigger)}
        >
          <FiRotateCcw />
        </button>
      </Show>
      <button
        type="button"
        class="eden-btn eden-btn-ghost eden-btn-square"
        aria-label={t(
          binding.origin === "default"
            ? "settings.shortcuts.unbind"
            : "settings.shortcuts.remove",
          { key: name(binding.trigger) },
        )}
        disabled={props.busy}
        onClick={() => props.onClear(binding.trigger)}
      >
        <FiX />
      </button>
    </li>
  );

  const LostDefault = (lost: ShortcutLostDefault) => (
    <li class="shortcut-binding shortcut-binding-lost">
      {Trigger(lost.trigger)}
      <span class="shortcut-lost-reason">
        {lost.reason === "reserved"
          ? t("settings.shortcuts.reserved")
          : lost.boundTo
            ? t("settings.shortcuts.usedBy", {
                action: props.labelOf(lost.boundTo),
              })
            : t("settings.shortcuts.unbound")}
      </span>
      <Show when={lost.reason === "overridden"}>
        <button
          type="button"
          class="eden-btn eden-btn-ghost eden-btn-square"
          aria-label={t("settings.shortcuts.restore", {
            key: name(lost.trigger),
          })}
          title={t("settings.shortcuts.resetHint")}
          disabled={props.busy}
          onClick={() => props.onReset(lost.trigger)}
        >
          <FiRotateCcw />
        </button>
      </Show>
    </li>
  );

  return (
    <li class="shortcut-row">
      <div class="shortcut-row-heading">
        <span class="shortcut-row-label">{label()}</span>
        <Show when={props.row.entry.broken}>
          <span class="eden-badge eden-badge-danger">
            {t("settings.shortcuts.missing")}
          </span>
        </Show>
      </div>
      <ul class="shortcut-bindings">
        <For each={props.row.entry.bindings}>{Binding}</For>
        <For each={props.row.entry.lostDefaults}>{LostDefault}</For>
      </ul>
      <Show when={!props.row.entry.broken}>
        <Show
          when={props.capturing}
          fallback={
            <button
              type="button"
              class="eden-btn eden-btn-secondary shortcut-add"
              disabled={props.busy}
              onClick={() => props.onCapture()}
            >
              <FiPlus aria-hidden="true" />
              {t("settings.shortcuts.add")}
            </button>
          }
        >
          <div class="shortcut-capture" role="status">
            <span>{t("settings.shortcuts.pressKey")}</span>
            <button
              type="button"
              class="eden-btn eden-btn-secondary"
              onClick={() => props.onCancelCapture()}
            >
              {t("settings.shortcuts.cancel")}
            </button>
          </div>
        </Show>
      </Show>
    </li>
  );
}
