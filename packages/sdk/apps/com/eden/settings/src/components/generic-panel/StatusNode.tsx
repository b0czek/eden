import type {
  SettingsPanelProgress,
  SettingsPanelStatusNode,
} from "@edenapp/types";
import { FiChevronDown, FiChevronUp } from "solid-icons/fi";
import { createSignal, Show } from "solid-js";
import { t } from "../../i18n";
import { badgeClass, localized } from "./utils";

const longCode = (text: string) =>
  text.length > 120 || text.split("\n").length > 3;

const CodeValue = (props: { id: string; text: string }) => {
  const [expanded, setExpanded] = createSignal(false);
  return (
    <div class="setting-code">
      <code
        id={props.id}
        class={`setting-code-value${longCode(props.text) && !expanded() ? " setting-code-collapsed" : ""}`}
      >
        {props.text}
      </code>
      <Show when={longCode(props.text)}>
        <button
          type="button"
          class="eden-btn eden-btn-ghost"
          aria-controls={props.id}
          aria-expanded={expanded()}
          onClick={() => setExpanded((current) => !current)}
        >
          <Show when={expanded()} fallback={<FiChevronDown aria-hidden />}>
            <FiChevronUp aria-hidden />
          </Show>
          {expanded() ? t("settings.showLess") : t("settings.showMore")}
        </button>
      </Show>
    </div>
  );
};

const Progress = (props: {
  label: string;
  progress: SettingsPanelProgress;
}) => {
  const amount = () =>
    props.progress === "indeterminate" ? undefined : props.progress;
  return (
    <div
      class={`setting-progress eden-progress${amount() ? "" : " setting-progress-indeterminate"}`}
      role="progressbar"
      aria-label={props.label}
      aria-valuemin={amount() ? 0 : undefined}
      aria-valuemax={amount()?.total}
      aria-valuenow={amount()?.completed}
    >
      <div
        class="eden-progress-bar"
        style={(() => {
          // An unknown amount moves a short bar across instead (App.css).
          const value = amount();
          return value
            ? { width: `${(value.completed / value.total) * 100}%` }
            : undefined;
        })()}
      />
    </div>
  );
};

export default function StatusNode(props: {
  node: SettingsPanelStatusNode;
  path: string;
}) {
  return (
    <>
      <div class="setting-info">
        <h4 class="setting-label">{localized(props.node.label)}</h4>
        <Show when={props.node.description}>
          {(value) => <p class="setting-description">{localized(value())}</p>}
        </Show>
        <Show when={props.node.detail}>
          {(value) => (
            <p class="eden-text-sm eden-text-muted">{localized(value())}</p>
          )}
        </Show>
        <Show when={props.node.progress}>
          {(progress) => (
            <Progress
              label={localized(props.node.label)}
              progress={progress()}
            />
          )}
        </Show>
      </div>
      <div class="setting-value">
        <Show when={props.node.value}>
          {(value) => (
            <Show
              when={props.node.format === "code"}
              fallback={<span>{localized(value())}</span>}
            >
              <CodeValue id={`${props.path}-value`} text={localized(value())} />
            </Show>
          )}
        </Show>
        <Show when={props.node.badge}>
          {(value) => (
            <span class={`eden-badge${badgeClass(value().tone)}`}>
              {localized(value().label)}
            </span>
          )}
        </Show>
      </div>
    </>
  );
}
