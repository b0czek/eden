import { createDialogs, DialogHost } from "@edenapp/solid-kit/dialogs";
import { createContext, type JSX, onCleanup, useContext } from "solid-js";

/** What the operator must accept before an action runs. */
export interface ActionConfirmation {
  title: string;
  body?: JSX.Element;
  tone: "neutral" | "danger";
  confirmLabel: string;
  cancelLabel?: string;
}

type Confirm = (confirmation: ActionConfirmation) => Promise<boolean>;

const ConfirmContext = createContext<Confirm>();

/** Owns the Settings app's confirmation dialog. */
export function ActionConfirmationProvider(props: { children: JSX.Element }) {
  const dialogs = createDialogs();
  const confirm: Confirm = (confirmation) =>
    dialogs.confirm({
      title: confirmation.title,
      message: confirmation.body,
      tone: confirmation.tone === "danger" ? "danger" : "default",
      confirmLabel: confirmation.confirmLabel,
      cancelLabel: confirmation.cancelLabel,
    });
  return (
    <ConfirmContext.Provider value={confirm}>
      {props.children}
      <DialogHost dialogs={dialogs} />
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
