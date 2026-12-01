import type {
  SettingsPanelButtonNode,
  SettingsPanelInputNode,
  SettingsPanelLocalizedText,
  SettingsPanelNode,
  SettingsPanelRowNode,
  SettingsPanelToggleNode,
  SettingsPanelValue,
} from "@edenapp/types";
import { type Accessor, createSignal, Show } from "solid-js";
import { useConfirmedAction } from "../../actionConfirmation";
import { placedFieldIssues } from "../../actionFailure";
import type { PanelAction } from "../../types";
import DialogNode from "./DialogNode";
import DisabledReason from "./DisabledReason";
import FieldControl from "./FieldControl";
import { fieldIssue } from "./fieldIssues";
import StatusNode from "./StatusNode";
import {
  describedBy,
  disabledReasonId,
  localized,
  nodeConfirmation,
  withParams,
} from "./utils";

export interface ResolvedNodeProps {
  node: SettingsPanelNode | SettingsPanelRowNode;
  path: string;
  inheritedDisabled?: boolean;
  busyActions: Accessor<ReadonlySet<string>>;
  onAction: PanelAction;
}

interface InteractiveProps<Node> {
  node: Node;
  path: string;
  disabled: boolean;
  /** Shown while the node itself is disabled. */
  reason?: SettingsPanelLocalizedText;
  busy: boolean;
  onAction: PanelAction;
}

const ButtonNode = (props: InteractiveProps<SettingsPanelButtonNode>) => {
  const confirmed = useConfirmedAction();
  const descriptionId = () =>
    props.node.description ? `${props.path}-description` : undefined;
  const reasonId = () => disabledReasonId(props.path, props.reason);
  return (
    <>
      <div class="setting-info">
        <Show when={props.node.description}>
          {(value) => (
            <p id={descriptionId()} class="setting-description">
              {localized(value())}
            </p>
          )}
        </Show>
        <DisabledReason
          id={`${props.path}-disabled-reason`}
          reason={props.reason}
        />
      </div>
      <button
        type="button"
        class={`eden-btn ${props.node.tone === "danger" ? "eden-btn-danger" : "eden-btn-secondary"}`}
        aria-describedby={describedBy(descriptionId(), reasonId())}
        disabled={props.disabled || props.busy}
        onClick={() => {
          // The operator confirms this action; a reload while the dialog is
          // open must not swap in another one.
          const { actionId } = props.node.action;
          const invocation = withParams(props.node.action);
          void confirmed(
            nodeConfirmation(props.node),
            () => props.onAction(props.path, actionId, invocation),
            () => !props.disabled && !props.busy,
          );
        }}
      >
        {localized(props.node.label)}
      </button>
    </>
  );
};

const ToggleNode = (props: InteractiveProps<SettingsPanelToggleNode>) => {
  const confirmed = useConfirmedAction();
  return (
    <>
      <label class="setting-info" for={`${props.path}-toggle`}>
        <h4 class="setting-label">{localized(props.node.label)}</h4>
        <Show when={props.node.description}>
          {(value) => <p class="setting-description">{localized(value())}</p>}
        </Show>
        <DisabledReason
          id={`${props.path}-disabled-reason`}
          reason={props.reason}
        />
      </label>
      <input
        id={`${props.path}-toggle`}
        class="eden-toggle"
        type="checkbox"
        checked={props.node.value}
        aria-describedby={disabledReasonId(props.path, props.reason)}
        disabled={props.disabled || props.busy}
        onChange={async (event) => {
          const control = event.currentTarget;
          const value = control.checked;
          try {
            await confirmed(nodeConfirmation(props.node), () =>
              props.onAction(props.path, props.node.action.actionId, {
                ...withParams(props.node.action),
                value,
              }),
            );
          } finally {
            control.checked = props.node.value;
          }
        }}
      />
    </>
  );
};

const InputNode = (props: InteractiveProps<SettingsPanelInputNode>) => {
  const confirmed = useConfirmedAction();
  const [issue, setIssue] = createSignal<string>();
  const issueId = () => (issue() ? `${props.path}-issue` : undefined);
  const check = (value: SettingsPanelValue) => {
    const message = fieldIssue(value, props.node.validation);
    setIssue(message);
    return message === undefined;
  };
  const run = async (value: SettingsPanelValue) => {
    const result = await confirmed(nodeConfirmation(props.node), () =>
      props.onAction(
        props.path,
        props.node.action.actionId,
        { ...withParams(props.node.action), value },
        ["value"],
      ),
    );
    const issues = placedFieldIssues(result?.error, ["value"]);
    if (issues?.value) setIssue(localized(issues.value));
  };
  return (
    <>
      <div class="setting-info">
        <label
          id={`${props.path}-label`}
          class="setting-label"
          for={`${props.path}-input`}
        >
          {localized(props.node.label)}
        </label>
        <Show when={props.node.description}>
          {(value) => <p class="setting-description">{localized(value())}</p>}
        </Show>
        <DisabledReason
          id={`${props.path}-disabled-reason`}
          reason={props.reason}
        />
        <Show when={issue()}>
          {(message) => (
            <p id={issueId()} class="field-error">
              {message()}
            </p>
          )}
        </Show>
      </div>
      <FieldControl
        field={props.node}
        inputId={`${props.path}-input`}
        value={props.node.value}
        disabled={props.disabled || props.busy}
        describedBy={describedBy(
          disabledReasonId(props.path, props.reason),
          issueId(),
        )}
        invalid={issue() !== undefined}
        check={check}
        deferCommit={
          props.node.input !== "checkbox" &&
          props.node.input !== "select" &&
          props.node.input !== "radio"
        }
        onInput={run}
      />
    </>
  );
};

const NodeByKind = (props: ResolvedNodeProps) => {
  const busy = () => props.busyActions().has(props.path);
  const disabled = () =>
    props.inheritedDisabled === true ||
    ("disabled" in props.node && props.node.disabled === true);
  const reason = () =>
    "disabled" in props.node && props.node.disabled
      ? props.node.disabledReason
      : undefined;
  switch (props.node.kind) {
    case "status":
      return <StatusNode node={props.node} path={props.path} />;
    case "button":
      return (
        <ButtonNode
          node={props.node}
          path={props.path}
          busy={busy()}
          disabled={disabled()}
          reason={reason()}
          onAction={props.onAction}
        />
      );
    case "toggle":
      return (
        <ToggleNode
          node={props.node}
          path={props.path}
          busy={busy()}
          disabled={disabled()}
          reason={reason()}
          onAction={props.onAction}
        />
      );
    case "input":
      return (
        <InputNode
          node={props.node}
          path={props.path}
          busy={busy()}
          disabled={disabled()}
          reason={reason()}
          onAction={props.onAction}
        />
      );
    case "dialog":
      return (
        <DialogNode
          node={props.node}
          path={props.path}
          busy={busy()}
          disabled={disabled()}
          reason={reason()}
          onAction={props.onAction}
        />
      );
    case "collection":
      return null;
  }
};

export default function ResolvedNode(props: ResolvedNodeProps) {
  return (
    <Show
      when={
        props.node.kind === "input"
          ? `input:${props.node.input}`
          : props.node.kind
      }
      keyed
    >
      {(_kind) => <NodeByKind {...props} />}
    </Show>
  );
}
