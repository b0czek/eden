import { Show } from "solid-js";
import { t } from "../i18n";

/** The way out on the left, and the one action of the present step. */
export function Footer(props: {
  /** Before a change this is Cancel; afterwards there is nothing to cancel. */
  cancels?: boolean;
  onClose: () => void;
  action?: { label: string; destructive?: boolean; run: () => void };
}) {
  return (
    <footer class="installer-footer">
      <button type="button" class="eden-btn" onClick={() => props.onClose()}>
        {props.cancels ? t("common.cancel") : t("common.close")}
      </button>
      <Show when={props.action}>
        {(action) => (
          <button
            type="button"
            class="eden-btn"
            classList={{
              "eden-btn-primary": !action().destructive,
              "eden-btn-danger": action().destructive,
            }}
            onClick={() => action().run()}
          >
            {action().label}
          </button>
        )}
      </Show>
    </footer>
  );
}
