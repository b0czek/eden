import type {
  SettingsPanelLocalizedText,
  SettingsPanelProgress,
} from "@edenapp/types";
import { localized } from "./utils";

/**
 * A status row's work in progress. An unknown amount has no ARIA values and
 * never shows a finished bar (App.css).
 */
export default function StatusProgress(props: {
  label: SettingsPanelLocalizedText;
  progress: SettingsPanelProgress;
}) {
  const amount = () =>
    props.progress === "indeterminate" ? undefined : props.progress;
  const share = () => {
    const value = amount();
    return value && `${(value.completed / value.total) * 100}%`;
  };
  return (
    <div
      class="setting-progress eden-progress"
      classList={{ "setting-progress-indeterminate": !amount() }}
      role="progressbar"
      aria-label={localized(props.label)}
      aria-valuemin={amount() ? 0 : undefined}
      aria-valuemax={amount()?.total}
      aria-valuenow={amount()?.completed}
    >
      <div class="eden-progress-bar" style={{ width: share() }} />
    </div>
  );
}
