import { createDialogs, DialogHost } from "@edenapp/solid-kit/dialogs";
import type {
  SettingsPanelCollectionNode,
  SettingsPanelConfirmation,
  SettingsPanelLocalizedText,
  SettingsPanelNode,
  SettingsPanelStatusNode,
} from "@edenapp/types";
import {
  createContext,
  createSignal,
  type JSX,
  onCleanup,
  Show,
  useContext,
} from "solid-js";
import { Portal } from "solid-js/web";
import { getLocalizedValue, locale } from "./i18n";

/** What the operator must accept before an action runs. */
export interface ActionConfirmation {
  title: string;
  body?: JSX.Element;
  tone: "neutral" | "danger";
  confirmLabel: string;
  cancelLabel?: string;
}

type InteractiveNode = Exclude<
  SettingsPanelNode,
  SettingsPanelStatusNode | SettingsPanelCollectionNode
>;

const text = (value: SettingsPanelLocalizedText) =>
  getLocalizedValue(value, locale());

/**
 * The confirmation a panel node asks for before its action runs, if any. A
 * button's deprecated `confirmation` text becomes the body, with the button
 * label as title and confirm label.
 */
export function nodeConfirmation(
  node: InteractiveNode,
): ActionConfirmation | undefined {
  const confirm: SettingsPanelConfirmation | undefined =
    node.confirm ??
    (node.kind === "button" && node.confirmation !== undefined
      ? {
          title: node.label,
          body: node.confirmation,
          tone: node.tone === "danger" ? "danger" : "neutral",
          confirmLabel: node.label,
        }
      : undefined);
  if (!confirm) return undefined;
  return {
    title: text(confirm.title),
    body: confirm.body && text(confirm.body),
    tone: confirm.tone ?? "neutral",
    confirmLabel: text(confirm.confirmLabel),
    cancelLabel: confirm.cancelLabel && text(confirm.cancelLabel),
  };
}

type Confirm = (confirmation: ActionConfirmation) => Promise<boolean>;

const ConfirmContext = createContext<Confirm>();

/**
 * Owns the Settings app's confirmation dialog. The dialog mounts at the end of
 * the document while a confirmation is open, so it covers a panel dialog that
 * asks for one.
 */
export function ActionConfirmationProvider(props: { children: JSX.Element }) {
  const dialogs = createDialogs();
  const [open, setOpen] = createSignal(0);
  const confirm: Confirm = async (confirmation) => {
    setOpen((count) => count + 1);
    try {
      return await dialogs.confirm({
        title: confirmation.title,
        message: confirmation.body,
        tone: confirmation.tone === "danger" ? "danger" : "default",
        confirmLabel: confirmation.confirmLabel,
        cancelLabel: confirmation.cancelLabel,
      });
    } finally {
      setOpen((count) => count - 1);
    }
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {props.children}
      <Show when={open() > 0}>
        <Portal>
          <DialogHost dialogs={dialogs} />
        </Portal>
      </Show>
    </ConfirmContext.Provider>
  );
}

/**
 * Returns a runner that asks for `confirmation`, when there is one, before it
 * starts `action`. The view can change while the dialog is open, so after the
 * operator accepts, the action starts only if the calling component is still
 * mounted and `allowed` still holds. The runner resolves to `undefined` when
 * the action did not start.
 */
export function useConfirmedAction() {
  const confirm = useContext(ConfirmContext);
  if (!confirm)
    throw new Error("useConfirmedAction requires ActionConfirmationProvider");
  let mounted = true;
  onCleanup(() => {
    mounted = false;
  });
  return async <T,>(
    confirmation: ActionConfirmation | undefined,
    action: () => Promise<T>,
    allowed: () => boolean = () => true,
  ): Promise<T | undefined> => {
    if (confirmation && !(await confirm(confirmation))) return undefined;
    if (!mounted || !allowed()) return undefined;
    return action();
  };
}
