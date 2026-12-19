import type {
  InputSource,
  ShortcutBinding,
  ShortcutCaptureEndReason,
  ShortcutLostDefault,
  ShortcutTrigger,
} from "@edenapp/types";
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiPlus,
  FiRotateCcw,
  FiX,
} from "solid-icons/fi";
import { TbOutlineKeyboard } from "solid-icons/tb";
import { For, Show } from "solid-js";
import { t } from "../../i18n";
import type { ShortcutRowModel } from "./model";
import {
  OfflineMarker,
  ShortcutKey,
  ShortcutSource,
  triggerName,
} from "./ShortcutKey";

export interface ShortcutEditorProps {
  row: ShortcutRowModel;
  label: string;
  groupName: string;
  sources: readonly InputSource[];
  /** Whether each trigger is a default that this binding overrides. */
  overridesDefault: (trigger: ShortcutTrigger) => boolean;
  labelOf: (actionId: string) => string;
  capturing: boolean;
  /** Why Eden ended the last capture without a press. */
  captureEnded?: ShortcutCaptureEndReason;
  busy: boolean;
  onBack: () => void;
  onCapture: () => void;
  onCancelCapture: () => void;
  onClear: (trigger: ShortcutTrigger) => void;
  onReset: (trigger: ShortcutTrigger) => void;
}

/** The keys of one action, with the controls that change them. */
export default function ShortcutEditor(props: ShortcutEditorProps) {
  const name = (trigger: ShortcutTrigger) =>
    triggerName(trigger, props.sources);

  const Binding = (binding: ShortcutBinding) => (
    <li class="shortcut-binding">
      <span class="shortcut-binding-key">
        <ShortcutKey
          trigger={binding.trigger}
          sources={props.sources}
          offline={binding.offline}
          bare
        />
        <ShortcutSource trigger={binding.trigger} sources={props.sources} />
        <Show when={binding.offline}>
          <OfflineMarker />
        </Show>
      </span>
      <span class="shortcut-binding-actions">
        <Show
          when={
            binding.origin === "override" &&
            props.overridesDefault(binding.trigger)
          }
        >
          <button
            type="button"
            class="eden-btn eden-btn-ghost"
            aria-label={t("settings.shortcuts.reset", {
              key: name(binding.trigger),
            })}
            disabled={props.busy}
            onClick={() => props.onReset(binding.trigger)}
          >
            <FiRotateCcw aria-hidden="true" />
            {t("settings.shortcuts.resetButton")}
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
      </span>
    </li>
  );

  const LostDefault = (lost: ShortcutLostDefault) => (
    <li class="shortcut-binding">
      <span class="shortcut-binding-key">
        <ShortcutKey trigger={lost.trigger} sources={props.sources} muted />
        <span class="shortcut-muted">
          {lost.reason === "reserved"
            ? t("settings.shortcuts.defaultReserved")
            : lost.boundTo
              ? t("settings.shortcuts.defaultUsedBy", {
                  action: props.labelOf(lost.boundTo),
                })
              : t("settings.shortcuts.defaultRemoved")}
        </span>
      </span>
      <Show when={lost.reason === "overridden"}>
        <button
          type="button"
          class="eden-btn eden-btn-ghost"
          aria-label={t("settings.shortcuts.restore", {
            key: name(lost.trigger),
          })}
          disabled={props.busy}
          onClick={() => props.onReset(lost.trigger)}
        >
          <FiRotateCcw aria-hidden="true" />
          {t("settings.shortcuts.restoreButton")}
        </button>
      </Show>
    </li>
  );

  return (
    <div class="shortcut-editor">
      <header class="shortcut-editor-header">
        <button
          type="button"
          class="eden-btn eden-btn-ghost eden-btn-square"
          aria-label={t("settings.back")}
          onClick={() => props.onBack()}
        >
          <FiArrowLeft />
        </button>
        <div class="shortcut-editor-heading">
          <h2 class="settings-section-title">{props.label}</h2>
          <p class="settings-section-description">{props.groupName}</p>
        </div>
      </header>

      <Show when={props.row.entry.broken}>
        <p class="shortcut-muted">{t("settings.shortcuts.missingDetail")}</p>
      </Show>

      <ul class="settings-section-card shortcut-bindings">
        <Show when={props.row.entry.bindings.length === 0}>
          <li class="shortcut-binding shortcut-muted">
            {t("settings.shortcuts.none")}
          </li>
        </Show>
        <For each={props.row.entry.bindings}>{Binding}</For>
        <For each={props.row.entry.lostDefaults}>{LostDefault}</For>
      </ul>

      <Show when={!props.row.entry.broken}>
        <Show
          when={props.capturing}
          fallback={
            <div class="shortcut-editor-footer">
              <Show when={props.captureEnded}>
                {(reason) => (
                  <div
                    class="eden-notice eden-notice-warning shortcut-capture-ended"
                    role="status"
                  >
                    <span class="eden-notice-icon">
                      <FiAlertTriangle aria-hidden="true" />
                    </span>
                    <span class="eden-notice-content">
                      {t(`settings.shortcuts.captureEnded.${reason()}`)}
                    </span>
                  </div>
                )}
              </Show>
              <button
                type="button"
                class="eden-btn eden-btn-primary"
                disabled={props.busy}
                onClick={() => props.onCapture()}
              >
                <FiPlus aria-hidden="true" />
                {t("settings.shortcuts.add")}
              </button>
            </div>
          }
        >
          <div class="shortcut-capture" role="status">
            <TbOutlineKeyboard
              class="shortcut-capture-icon"
              aria-hidden="true"
            />
            <div class="shortcut-capture-text">
              <strong>{t("settings.shortcuts.pressKey")}</strong>
              <span>{t("settings.shortcuts.pressKeyHint")}</span>
            </div>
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
    </div>
  );
}
