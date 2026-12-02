import type {
  SettingsPanelActionInvocation,
  SettingsPanelButtonNode,
  SettingsPanelInputNode,
  SettingsPanelLocalizedText,
  SettingsPanelNode,
  SettingsPanelRowNode,
  SettingsPanelStatusNode,
  SettingsPanelToggleNode,
  SettingsPanelValue,
} from "@edenapp/types";
import { type Accessor, createSignal, onCleanup, Show } from "solid-js";
import { unwrap } from "solid-js/store";
import { useActionFile } from "../../actionFile";
import { useConfirm } from "../../confirmation";
import type { PanelAction } from "../../types";
import CodeValue from "./CodeValue";
import DialogNode from "./DialogNode";
import DisabledReason from "./DisabledReason";
import FieldControl from "./FieldControl";
import { fieldIssue } from "./fieldIssues";
import StatusProgress from "./StatusProgress";
import {
  badgeClass,
  describedBy,
  disabledReasonId,
  localized,
  withParams,
} from "./utils";

export interface ResolvedNodeProps {
  node: SettingsPanelNode | SettingsPanelRowNode;
  path: string;
  inheritedDisabled?: boolean;
  /** The element that says why the enclosing item is disabled. */
  inheritedReasonId?: string;
  /**
   * Set when the enclosing item shows this node's disabled reason: the ID of
   * that text. The node then refers to it and does not show the reason itself.
   */
  ownReasonId?: string;
  busyActions: Accessor<Set<string>>;
  onAction: PanelAction;
}

const StatusNode = (props: { node: SettingsPanelStatusNode; path: string }) => (
  <>
    <div class="setting-info">
      <h4 id={`${props.path}-label`} class="setting-label">
        {localized(props.node.label)}
      </h4>
      <Show when={props.node.description}>
        {(value) => <p class="setting-description">{localized(value())}</p>}
      </Show>
      <Show when={props.node.detail}>
        {(value) => <p class="setting-detail">{localized(value())}</p>}
      </Show>
      <Show when={props.node.progress}>
        {(progress) => (
          <StatusProgress label={props.node.label} progress={progress()} />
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
            <CodeValue
              id={`${props.path}-value`}
              labelId={`${props.path}-label`}
              text={localized(value())}
            />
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

const ButtonNode = (props: {
  node: SettingsPanelButtonNode;
  path: string;
  disabled: boolean;
  /** Shown while the node itself is disabled. */
  reason?: SettingsPanelLocalizedText;
  /** The elements that say why the control is disabled. */
  reasonId?: string;
  busy: boolean;
  onAction: PanelAction;
}) => {
  const confirm = useConfirm();
  const actionFile = useActionFile();
  let confirming = false;
  const [picking, setPicking] = createSignal(false);
  let mounted = true;
  onCleanup(() => {
    mounted = false;
  });
  const press = async () => {
    // A reload can change the node while the operator reads the question.
    // The action that runs is the one the operator tapped.
    const path = props.path;
    const actionId = props.node.action.actionId;
    const invocation: SettingsPanelActionInvocation = structuredClone(
      unwrap(withParams(props.node.action)),
    );
    const confirmation = props.node.confirmation;
    if (confirmation) {
      if (confirming) return;
      confirming = true;
      try {
        const label = localized(props.node.label);
        const accepted = await confirm({
          title: label,
          message: localized(confirmation),
          confirmLabel: label,
          tone: props.node.tone === "danger" ? "danger" : "default",
        });
        if (!accepted) return;
      } finally {
        confirming = false;
      }
    }
    if (actionFile.declares(actionId)) {
      setPicking(true);
      try {
        const file = await actionFile.pick(actionId);
        // A cancelled pick runs nothing. A button that went away or became
        // unavailable while the picker was open does not run its action.
        if (!file || !mounted || props.disabled) return;
        invocation.file = file;
      } catch (error) {
        console.error("Failed to open the file picker:", error);
        return;
      } finally {
        setPicking(false);
      }
    }
    void props.onAction(path, actionId, invocation);
  };
  return (
    <>
      <Show when={props.node.description || props.reason}>
        <div class="setting-info">
          <Show when={props.node.description}>
            {(value) => (
              <p id={`${props.path}/description`} class="setting-description">
                {localized(value())}
              </p>
            )}
          </Show>
          <DisabledReason
            id={`${props.path}-disabled-reason`}
            reason={props.reason}
          />
        </div>
      </Show>
      <button
        type="button"
        class={`eden-btn ${props.node.tone === "danger" ? "eden-btn-danger" : "eden-btn-secondary"}`}
        aria-describedby={describedBy(
          props.node.description ? `${props.path}/description` : undefined,
          props.reasonId,
        )}
        disabled={props.disabled || props.busy || picking()}
        onClick={() => void press()}
      >
        {localized(props.node.label)}
      </button>
    </>
  );
};

const ToggleNode = (props: {
  node: SettingsPanelToggleNode;
  path: string;
  disabled: boolean;
  /** Shown while the node itself is disabled. */
  reason?: SettingsPanelLocalizedText;
  /** The elements that say why the control is disabled. */
  reasonId?: string;
  busy: boolean;
  onAction: PanelAction;
}) => (
  <>
    <div class="setting-info">
      <label class="setting-label" for={`${props.path}-toggle`}>
        {localized(props.node.label)}
      </label>
      <Show when={props.node.description}>
        {(value) => (
          <p id={`${props.path}/description`} class="setting-description">
            {localized(value())}
          </p>
        )}
      </Show>
      <DisabledReason
        id={`${props.path}-disabled-reason`}
        reason={props.reason}
      />
    </div>
    <input
      id={`${props.path}-toggle`}
      class="eden-toggle"
      type="checkbox"
      aria-describedby={describedBy(
        props.node.description ? `${props.path}/description` : undefined,
        props.reasonId,
      )}
      checked={props.node.value}
      disabled={props.disabled || props.busy}
      onChange={async (event) => {
        const control = event.currentTarget;
        try {
          await props.onAction(props.path, props.node.action.actionId, {
            ...withParams(props.node.action),
            value: control.checked,
          });
        } finally {
          control.checked = props.node.value;
        }
      }}
    />
  </>
);

const InputNode = (props: {
  node: SettingsPanelInputNode;
  path: string;
  disabled: boolean;
  /** Shown while the node itself is disabled. */
  reason?: SettingsPanelLocalizedText;
  /** The elements that say why the control is disabled. */
  reasonId?: string;
  busy: boolean;
  onAction: PanelAction;
}) => {
  const [issue, setIssue] = createSignal<string>();
  const issueId = () => (issue() ? `${props.path}-issue` : undefined);
  const check = (value: SettingsPanelValue) => {
    const message = fieldIssue(value, props.node.validation);
    setIssue(message);
    return message === undefined;
  };
  return (
    <>
      <div class="setting-info">
        <label
          id={`${props.path}-input-label`}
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
        describedBy={describedBy(issueId(), props.reasonId)}
        invalid={Boolean(issue())}
        check={check}
        deferCommit={
          props.node.input !== "checkbox" &&
          props.node.input !== "select" &&
          props.node.input !== "radio"
        }
        onInput={(value) =>
          props.onAction(props.path, props.node.action.actionId, {
            ...withParams(props.node.action),
            value,
          })
        }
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
    "disabled" in props.node && props.node.disabled === true
      ? props.node.disabledReason
      : undefined;
  const shownReason = () =>
    props.ownReasonId === undefined ? reason() : undefined;
  const reasonId = () =>
    describedBy(
      props.ownReasonId ?? disabledReasonId(props.path, reason()),
      props.inheritedReasonId,
    );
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
          reason={shownReason()}
          reasonId={reasonId()}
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
          reason={shownReason()}
          reasonId={reasonId()}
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
          reason={shownReason()}
          reasonId={reasonId()}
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
          showReason={props.ownReasonId === undefined}
          reasonId={reasonId()}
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
