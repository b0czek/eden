import { FiAlertTriangle, FiCheckCircle, FiInfo } from "solid-icons/fi";
import type { JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
import { t } from "../i18n";

const ICONS = {
  info: FiInfo,
  success: FiCheckCircle,
  warning: FiAlertTriangle,
  danger: FiAlertTriangle,
};

/** A statement that the user must not miss, with its icon. */
export function Notice(props: {
  tone: keyof typeof ICONS;
  role?: "status" | "alert";
  children: JSX.Element;
}) {
  return (
    <div class="installer-notice" role={props.role}>
      <Dynamic
        component={ICONS[props.tone]}
        size={24}
        class={`installer-${props.tone}`}
        aria-hidden="true"
      />
      <div>{props.children}</div>
    </div>
  );
}

/** Eden's original message, for the person who has to find the cause. */
export function Details(props: { text: string }) {
  return (
    <div class="installer-details">
      {t("installer.details")}
      <pre>{props.text}</pre>
    </div>
  );
}
