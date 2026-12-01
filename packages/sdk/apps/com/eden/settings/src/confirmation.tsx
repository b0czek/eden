import { createDialogs, DialogHost } from "@edenapp/solid-kit/dialogs";
import { createContext, type JSX, onCleanup, useContext } from "solid-js";

/** What the operator accepts or refuses before an action runs. */
export interface Confirmation {
  title: string;
  message: JSX.Element;
  confirmLabel: string;
  tone: "default" | "danger";
}

type Confirm = (confirmation: Confirmation) => Promise<boolean>;

const ConfirmationContext = createContext<ReturnType<typeof createDialogs>>();

/** Shows the confirmations that components inside it ask for. */
export function ConfirmationHost(props: { children: JSX.Element }) {
  const dialogs = createDialogs();
  return (
    <ConfirmationContext.Provider value={dialogs}>
      {props.children}
      <DialogHost dialogs={dialogs} />
    </ConfirmationContext.Provider>
  );
}

/**
 * Returns a function that asks the operator to confirm and resolves to the
 * answer. When the calling component unmounts, its open or queued
 * confirmation closes as refused.
 */
export function useConfirm(): Confirm {
  const dialogs = useContext(ConfirmationContext);
  if (!dialogs) throw new Error("useConfirm requires a ConfirmationHost");
  const owner = new AbortController();
  onCleanup(() => owner.abort());
  return (confirmation) =>
    dialogs.confirm({ ...confirmation, signal: owner.signal });
}
