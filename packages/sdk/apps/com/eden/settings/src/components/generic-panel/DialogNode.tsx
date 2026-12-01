import type {
  SettingsPanelDialogField,
  SettingsPanelDialogNode,
  SettingsPanelError,
  SettingsPanelLocalizedText,
  SettingsPanelValue,
} from "@edenapp/types";
import { FiX } from "solid-icons/fi";
import {
  batch,
  createEffect,
  createSignal,
  For,
  onCleanup,
  Show,
} from "solid-js";
import { Portal } from "solid-js/web";
import { nodeConfirmation, useConfirmedAction } from "../../actionConfirmation";
import {
  needsFailureNotice,
  placedFieldIssues,
  useFailureDisplay,
} from "../../actionFailure";
import { t } from "../../i18n";
import type { PanelAction } from "../../types";
import ActionNotice from "../ActionNotice";
import DisabledReason from "./DisabledReason";
import FieldControl from "./FieldControl";
import { fieldIssue } from "./fieldIssues";
import { localized, withParams } from "./utils";

interface DialogNodeProps {
  node: SettingsPanelDialogNode;
  path: string;
  disabled: boolean;
  /** Shown while the node itself is disabled. */
  reason?: SettingsPanelLocalizedText;
  /** The elements that say why the control is disabled. */
  reasonId?: string;
  busy: boolean;
  onAction: PanelAction;
}

const fieldErrors = (fields: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(fields).map(([path, message]) => [
      path.startsWith("fields.") ? path.slice(7) : path,
      message,
    ]),
  );

export default function DialogNode(props: DialogNodeProps) {
  const confirmed = useConfirmedAction();
  const [open, setOpen] = createSignal(false);
  // While it is open, the dialog shows its action's whole failure.
  const failureDisplay = useFailureDisplay(
    () => props.node.dialog.fields.map((field) => field.id),
    { notice: true, open },
  );
  const [values, setValues] = createSignal<Record<string, SettingsPanelValue>>(
    {},
  );
  const [errors, setErrors] = createSignal<Record<string, string>>({});
  // A failure that the open dialog shows above its fields.
  const [failure, setFailure] = createSignal<SettingsPanelError>();
  let fieldKinds = new Map<string, string>();
  const fieldValue = (field: SettingsPanelDialogField) =>
    fieldKinds.get(field.id) === field.input ? values()[field.id] : field.value;

  createEffect(() => {
    const fields = props.node.dialog.fields;
    if (!open()) return;

    const nextKinds = new Map(fields.map((field) => [field.id, field.input]));
    batch(() => {
      setValues((current) =>
        Object.fromEntries(
          fields.flatMap((field) => {
            const compatible = fieldKinds.get(field.id) === field.input;
            if (compatible && Object.hasOwn(current, field.id))
              return [[field.id, current[field.id]]];
            return field.input === "password" || field.value === undefined
              ? []
              : [[field.id, field.value]];
          }),
        ),
      );
      setErrors((current) =>
        Object.fromEntries(
          fields.flatMap((field) =>
            fieldKinds.get(field.id) === field.input && current[field.id]
              ? [[field.id, current[field.id]]]
              : [],
          ),
        ),
      );
      fieldKinds = nextKinds;
    });
  });

  const clearPasswords = () =>
    setValues((current) => {
      const next = { ...current };
      for (const field of props.node.dialog.fields)
        if (field.input === "password") delete next[field.id];
      return next;
    });
  onCleanup(() => setValues({}));
  const close = () => {
    if (props.busy) return;
    clearPasswords();
    setErrors({});
    setOpen(false);
  };
  const openDialog = () => {
    fieldKinds = new Map(
      props.node.dialog.fields.map((field) => [field.id, field.input]),
    );
    setValues(
      Object.fromEntries(
        props.node.dialog.fields.flatMap((field) =>
          field.input === "password" || field.value === undefined
            ? []
            : [[field.id, field.value]],
        ),
      ),
    );
    setErrors({});
    setFailure(undefined);
    setOpen(true);
  };
  const readFields = (
    form: HTMLFormElement,
  ): Record<string, SettingsPanelValue> => {
    const data = new FormData(form);
    const fields: Record<string, SettingsPanelValue> = {};
    for (const field of props.node.dialog.fields) {
      if (field.input === "checkbox") {
        fields[field.id] = data.has(field.id);
        continue;
      }
      const raw = data.get(field.id);
      if (field.input === "number" || field.input === "range") {
        // The browser reports text that is not a number as an empty value.
        const control = form.elements.namedItem(field.id);
        if (control instanceof HTMLInputElement && control.validity.badInput) {
          fields[field.id] = Number.NaN;
          continue;
        }
      }
      if (
        typeof raw !== "string" ||
        ((field.input === "number" || field.input === "range") && raw === "")
      )
        continue;
      fields[field.id] =
        field.input === "number" || field.input === "range" ? Number(raw) : raw;
    }
    return fields;
  };
  const validate = (valuesToValidate: Record<string, SettingsPanelValue>) => {
    const next: Record<string, string> = {};
    for (const field of props.node.dialog.fields) {
      const issue = fieldIssue(valuesToValidate[field.id], field.validation);
      if (issue) next[field.id] = issue;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const fields = readFields(form);
    if (!validate(fields)) return;
    const display = failureDisplay();
    // The operator confirms this action; a reload while the confirmation is
    // open must not swap in another one.
    const { actionId } = props.node.action;
    const invocation = {
      ...withParams(props.node.action),
      ...(Object.keys(fields).length ? { fields } : {}),
    };
    setFailure(undefined);
    let started = false;
    try {
      const result = await confirmed(
        nodeConfirmation(props.node),
        () => {
          started = true;
          return props.onAction(props.path, actionId, invocation, display);
        },
        () => !props.disabled && !props.busy,
      );
      if (result?.error && needsFailureNotice(result.error, display))
        setFailure(result.error);
      const issues = placedFieldIssues(result?.error, display);
      if (result?.success) {
        setValues({});
        setErrors({});
        setOpen(false);
      } else if (issues)
        setErrors(
          Object.fromEntries(
            Object.entries(issues).map(([id, text]) => [id, localized(text)]),
          ),
        );
      else if (result?.error?.fields)
        setErrors(fieldErrors(result.error.fields));
    } finally {
      // Passwords never outlive an attempt that reached the panel. A declined
      // confirmation leaves them for the operator to submit again.
      if (started) {
        for (const password of form.querySelectorAll<HTMLInputElement>(
          'input[type="password"]',
        ))
          password.value = "";
        clearPasswords();
      }
    }
  };

  return (
    <>
      <div class="setting-info">
        <h4 class="setting-label">{localized(props.node.label)}</h4>
        <Show when={props.node.description}>
          {(value) => <p class="setting-description">{localized(value())}</p>}
        </Show>
        <DisabledReason
          id={`${props.path}-disabled-reason`}
          reason={props.reason}
        />
      </div>
      <button
        type="button"
        class="eden-btn eden-btn-secondary"
        aria-describedby={props.reasonId}
        disabled={props.busy || props.disabled}
        onClick={openDialog}
      >
        {localized(props.node.buttonLabel)}
      </button>
      <Show when={open()}>
        <Portal>
          <div class="eden-modal-overlay">
            <form
              class="eden-modal eden-modal-sm"
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${props.path}-title`}
              noValidate
              onSubmit={submit}
            >
              <div class="eden-modal-header">
                <h3 id={`${props.path}-title`} class="eden-modal-title">
                  {localized(props.node.dialog.title)}
                </h3>
                <button
                  type="button"
                  class="eden-modal-close"
                  aria-label={t("common.close")}
                  disabled={props.busy}
                  onClick={close}
                >
                  <FiX aria-hidden="true" />
                </button>
              </div>
              <div class="eden-modal-body eden-flex-col eden-gap-md">
                <Show when={failure()}>
                  {(error) => <ActionNotice error={error()} />}
                </Show>
                <Show when={props.node.dialog.description}>
                  {(description) => <p>{localized(description())}</p>}
                </Show>
                <For each={props.node.dialog.fields}>
                  {(field) => {
                    const inputId = `${props.path}-${field.id}`;
                    return (
                      <div class="eden-form-group">
                        <label
                          id={`${inputId}-label`}
                          class="eden-form-label"
                          for={inputId}
                        >
                          {localized(field.label)}
                        </label>
                        <FieldControl
                          field={field}
                          inputId={inputId}
                          value={fieldValue(field)}
                          disabled={props.busy || props.disabled}
                          describedBy={
                            errors()[field.id] ? `${inputId}-error` : undefined
                          }
                          invalid={errors()[field.id] !== undefined}
                          onInput={(value) => {
                            fieldKinds.set(field.id, field.input);
                            setValues((current) => ({
                              ...current,
                              [field.id]: value,
                            }));
                            setErrors((current) => {
                              const next = { ...current };
                              delete next[field.id];
                              return next;
                            });
                          }}
                        />
                        <Show when={field.description}>
                          {(description) => (
                            <span class="eden-text-sm eden-text-muted">
                              {localized(description())}
                            </span>
                          )}
                        </Show>
                        <Show when={errors()[field.id]}>
                          {(error) => (
                            <span id={`${inputId}-error`} class="field-error">
                              {error()}
                            </span>
                          )}
                        </Show>
                      </div>
                    );
                  }}
                </For>
                <DisabledReason
                  id={`${props.path}-dialog-disabled-reason`}
                  reason={props.reason}
                />
              </div>
              <div class="eden-modal-footer">
                <button
                  type="button"
                  class="eden-btn eden-btn-secondary"
                  disabled={props.busy}
                  onClick={close}
                >
                  {localized(props.node.dialog.cancelLabel)}
                </button>
                <button
                  type="submit"
                  class="eden-btn eden-btn-primary"
                  aria-describedby={
                    props.reason
                      ? `${props.path}-dialog-disabled-reason`
                      : undefined
                  }
                  disabled={props.busy || props.disabled}
                >
                  {props.busy
                    ? t("settings.operationPending")
                    : localized(props.node.dialog.submitLabel)}
                </button>
              </div>
            </form>
          </div>
        </Portal>
      </Show>
    </>
  );
}
