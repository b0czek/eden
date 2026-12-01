import type { SettingsPanelError } from "@edenapp/types";
import { FiAlertCircle, FiAlertTriangle } from "solid-icons/fi";
import { Show } from "solid-js";
import { getLocalizedValue, locale, t } from "../i18n";

/** The selected panel's action failure. */
export default function ActionNotice(props: { error: SettingsPanelError }) {
  const failure = () => props.error.failure;
  const warning = () => failure()?.outcome === "unknown";
  return (
    <div
      class={`operation-notice eden-notice ${warning() ? "eden-notice-warning" : "eden-notice-danger"}`}
      role="alert"
    >
      <span class="eden-notice-icon" aria-hidden="true">
        <Show when={warning()} fallback={<FiAlertCircle />}>
          <FiAlertTriangle />
        </Show>
      </span>
      <div class="eden-notice-content">
        <div class="eden-notice-title">
          <Show
            when={failure()}
            fallback={t(`settings.errors.${props.error.code}`)}
          >
            {(value) => getLocalizedValue(value().title, locale())}
          </Show>
        </div>
        <Show when={failure()?.detail}>
          {(detail) => (
            <p class="eden-notice-detail">
              {getLocalizedValue(detail(), locale())}
            </p>
          )}
        </Show>
      </div>
    </div>
  );
}
