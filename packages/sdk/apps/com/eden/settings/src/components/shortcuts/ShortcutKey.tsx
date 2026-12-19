import type { InputSource, ShortcutTrigger } from "@edenapp/types";
import {
  TbOutlineDeviceRemote,
  TbOutlineKeyboard,
  TbOutlinePlugConnectedX,
} from "solid-icons/tb";
import { Show } from "solid-js";
import { t } from "../../i18n";
import { describeTrigger } from "./model";

export interface ShortcutKeyProps {
  trigger: ShortcutTrigger;
  sources: readonly InputSource[];
  /** The binding's source is not connected. */
  offline?: boolean;
  /** A default that no longer runs the action. */
  muted?: boolean;
  /** Leave out the source icon and the offline label, which the caller shows. */
  bare?: boolean;
}

export const describe = (
  trigger: ShortcutTrigger,
  sources: readonly InputSource[],
) => describeTrigger(trigger, sources, t("settings.shortcuts.keyboard"));

/** The name of a trigger in a sentence: "Operator panel Start", "Ctrl+R". */
export const triggerName = (
  trigger: ShortcutTrigger,
  sources: readonly InputSource[],
) => {
  const { source, key } = describe(trigger, sources);
  return trigger.source === "keyboard" ? key : `${source} ${key}`;
};

/**
 * A key cap. A key of an external source carries the source's icon. A key of
 * an offline source is dimmed and says that it is offline.
 */
export function ShortcutKey(props: ShortcutKeyProps) {
  const described = () => describe(props.trigger, props.sources);
  const external = () => props.trigger.source !== "keyboard";
  return (
    <span
      class="shortcut-key"
      classList={{
        "shortcut-key-dimmed": props.offline || props.muted,
      }}
      title={described().source}
    >
      <Show when={external() && !props.bare}>
        <TbOutlineDeviceRemote class="shortcut-key-icon" aria-hidden="true" />
      </Show>
      <kbd class="shortcut-keycap">{described().key}</kbd>
      <Show when={props.offline && !props.bare}>
        <OfflineMarker />
      </Show>
    </span>
  );
}

export function OfflineMarker() {
  return (
    <span class="shortcut-offline">
      <TbOutlinePlugConnectedX class="shortcut-key-icon" aria-hidden="true" />
      {t("settings.shortcuts.offline")}
    </span>
  );
}

/** The source's icon and name, for the editor. */
export function ShortcutSource(props: {
  trigger: ShortcutTrigger;
  sources: readonly InputSource[];
}) {
  return (
    <span class="shortcut-source">
      <Show
        when={props.trigger.source !== "keyboard"}
        fallback={<TbOutlineKeyboard aria-hidden="true" />}
      >
        <TbOutlineDeviceRemote aria-hidden="true" />
      </Show>
      {describe(props.trigger, props.sources).source}
    </span>
  );
}
