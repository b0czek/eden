import type { SettingsPanelLocalizedText } from "@edenapp/types";
import { Show } from "solid-js";
import { localized } from "./utils";

/** Why a control is disabled, shown as text with the control. */
export default function DisabledReason(props: {
  id: string;
  reason?: SettingsPanelLocalizedText;
}) {
  return (
    <Show when={props.reason}>
      {(reason) => (
        <p id={props.id} class="setting-reason">
          {localized(reason())}
        </p>
      )}
    </Show>
  );
}
