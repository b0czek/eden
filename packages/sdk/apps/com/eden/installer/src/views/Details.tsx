import { t } from "../i18n";

/** Eden's original message, for the person who has to find the cause. */
export function Details(props: { text: string }) {
  return (
    <div class="installer-details">
      {t("installer.details")}
      <pre>{props.text}</pre>
    </div>
  );
}
