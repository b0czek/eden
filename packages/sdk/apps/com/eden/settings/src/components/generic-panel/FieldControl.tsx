import type {
  SettingsPanelDialogField,
  SettingsPanelInputNode,
  SettingsPanelValue,
} from "@edenapp/types";
import {
  batch,
  createEffect,
  createSignal,
  For,
  Match,
  Show,
  Switch,
} from "solid-js";
import { localized } from "./utils";

type Field = SettingsPanelDialogField | SettingsPanelInputNode;

interface FieldControlProps {
  field: Field;
  inputId: string;
  value: SettingsPanelValue | undefined;
  disabled?: boolean;
  /** The IDs of the elements that describe the control. */
  describedBy?: string;
  onInput(value: SettingsPanelValue): unknown;
  deferCommit?: boolean;
  /** Returns false to keep a value from being committed. */
  check?: (value: SettingsPanelValue) => boolean;
  /** True while the field shows an issue with its value. */
  invalid?: boolean;
}

export default function FieldControl(props: FieldControlProps) {
  const [draft, setDraft] = createSignal<SettingsPanelValue>(
    props.value ?? (props.field.input === "checkbox" ? false : ""),
  );
  const [dirty, setDirty] = createSignal(false);
  const [completed, setCompleted] = createSignal(0);
  createEffect(() => {
    if (!dirty())
      setDraft(props.value ?? (props.field.input === "checkbox" ? false : ""));
  });
  const value = () => (props.deferCommit ? draft() : props.value);

  // Reconciliation may retain the same value after the browser edits the DOM.
  // Write the property again when an action settles, even for unchanged values.
  const syncControl = (
    control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  ) => {
    createEffect(() => {
      completed();
      const current = value();
      // The control keeps text that is not a number so it can be corrected.
      if (typeof current === "number" && Number.isNaN(current)) return;
      // Keep the operator's text, such as "1." or "1.0", while it still
      // means the same number.
      if (
        typeof current === "number" &&
        control.value !== "" &&
        Number(control.value) === current
      )
        return;
      if (control instanceof HTMLInputElement && control.type === "checkbox")
        control.checked = current === true;
      else if (control instanceof HTMLInputElement && control.type === "radio")
        control.checked = String(current ?? "") === control.value;
      else control.value = String(current ?? "");
    });
  };
  const submit = async (next: SettingsPanelValue) => {
    try {
      await props.onInput(next);
    } finally {
      setCompleted((count) => count + 1);
    }
  };
  const accepts = (next: SettingsPanelValue) => props.check?.(next) !== false;
  const update = (next: SettingsPanelValue) => {
    if (!props.deferCommit) {
      if (accepts(next)) void submit(next);
      else setCompleted((count) => count + 1);
      return;
    }
    batch(() => {
      setDraft(next);
      setDirty(true);
    });
  };
  // A rejected draft stays in the control so that the operator can correct it.
  // An emptied number field that is not required shows the panel's value again.
  const commit = (next = draft()) => {
    if (!props.deferCommit || !dirty() || !accepts(next)) return;
    setDirty(false);
    if (next === null) setCompleted((count) => count + 1);
    else void submit(next);
  };
  // An empty number field holds no value. The browser also reports text that
  // is not a number as empty, so that is told apart as NaN.
  const parse = (control: HTMLInputElement): SettingsPanelValue => {
    if (props.field.input !== "number" && props.field.input !== "range")
      return control.value;
    if (control.validity.badInput) return Number.NaN;
    return control.value === "" ? null : Number(control.value);
  };

  return (
    <Switch>
      <Match when={props.field.input === "select"}>
        <select
          ref={syncControl}
          id={props.inputId}
          name={props.field.id}
          class="eden-select"
          aria-describedby={props.describedBy}
          aria-invalid={props.invalid ? true : undefined}
          disabled={props.disabled}
          value={String(value() ?? "")}
          onChange={(event) => update(event.currentTarget.value)}
        >
          <For each={"options" in props.field ? props.field.options : []}>
            {(option) => (
              <option value={option.value}>{localized(option.label)}</option>
            )}
          </For>
        </select>
      </Match>
      <Match when={props.field.input === "radio"}>
        <div
          class="eden-radio-group"
          role="radiogroup"
          aria-labelledby={`${props.inputId}-label`}
          aria-describedby={props.describedBy}
        >
          <For each={"options" in props.field ? props.field.options : []}>
            {(option, index) => {
              const descriptionId = () =>
                option.description
                  ? `${props.inputId}/option:${index()}`
                  : undefined;
              return (
                <div class="settings-radio-choice">
                  <label class="eden-radio-option">
                    <input
                      ref={syncControl}
                      class="eden-radio"
                      type="radio"
                      name={
                        "kind" in props.field ? props.inputId : props.field.id
                      }
                      value={option.value}
                      disabled={props.disabled}
                      checked={String(value() ?? "") === option.value}
                      aria-describedby={descriptionId()}
                      onChange={() => update(option.value)}
                    />
                    <span>{localized(option.label)}</span>
                  </label>
                  <Show when={option.description}>
                    {(description) => (
                      <p
                        id={descriptionId()}
                        class="settings-option-description"
                      >
                        {localized(description())}
                      </p>
                    )}
                  </Show>
                </div>
              );
            }}
          </For>
        </div>
      </Match>
      <Match when={props.field.input === "textarea"}>
        <textarea
          ref={syncControl}
          id={props.inputId}
          name={props.field.id}
          class="eden-textarea"
          aria-describedby={props.describedBy}
          aria-invalid={props.invalid ? true : undefined}
          disabled={props.disabled}
          value={String(value() ?? "")}
          placeholder={localized(props.field.placeholder)}
          onInput={(event) => update(event.currentTarget.value)}
          onBlur={(event) => commit(event.currentTarget.value)}
        />
      </Match>
      <Match when={props.field.input === "checkbox"}>
        <input
          ref={syncControl}
          id={props.inputId}
          name={props.field.id}
          class="eden-checkbox"
          aria-describedby={props.describedBy}
          type="checkbox"
          disabled={props.disabled}
          checked={value() === true}
          onChange={(event) => update(event.currentTarget.checked)}
        />
      </Match>
      <Match when={true}>
        <input
          ref={syncControl}
          id={props.inputId}
          name={props.field.id}
          class="eden-input"
          aria-describedby={props.describedBy}
          aria-invalid={props.invalid ? true : undefined}
          type={
            props.field.input === "password" ? "password" : props.field.input
          }
          disabled={props.disabled}
          min={props.field.validation?.min}
          max={props.field.validation?.max}
          step={props.field.validation?.step}
          minlength={props.field.validation?.minLength}
          maxlength={props.field.validation?.maxLength}
          required={props.field.validation?.required}
          autocomplete={
            "autocomplete" in props.field ? props.field.autocomplete : undefined
          }
          placeholder={localized(props.field.placeholder)}
          onInput={(event) => update(parse(event.currentTarget))}
          onChange={
            props.field.input === "range" || props.field.input === "color"
              ? (event) => commit(parse(event.currentTarget))
              : undefined
          }
          onBlur={(event) => commit(parse(event.currentTarget))}
        />
      </Match>
    </Switch>
  );
}
