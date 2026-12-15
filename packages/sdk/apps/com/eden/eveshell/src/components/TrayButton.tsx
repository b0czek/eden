import type { TrayItem } from "@edenapp/types";
import { Show } from "solid-js";

interface TrayButtonProps {
  item: TrayItem;
  onClick: () => void;
}

const BADGE_MAX = 99;

export default function TrayButton(props: TrayButtonProps) {
  return (
    <button
      type="button"
      class="eden-btn eden-btn-ghost eden-btn-square tray-button"
      title={props.item.label}
      aria-label={props.item.label}
      onClick={() => props.onClick()}
    >
      {/* The icon is a mask, so it takes the shell text color in both themes. */}
      <span
        class="tray-button-icon"
        aria-hidden="true"
        style={{ "mask-image": `url("${props.item.icon}")` }}
      />
      <Show when={props.item.badge > 0}>
        <span
          class={`tray-button-badge tray-button-badge-${props.item.badgeTone}`}
          aria-hidden="true"
        >
          {props.item.badge > BADGE_MAX ? `${BADGE_MAX}+` : props.item.badge}
        </span>
      </Show>
    </button>
  );
}
