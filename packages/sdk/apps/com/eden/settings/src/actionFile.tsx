import { filePicker } from "@edenapp/tablets";
import type {
  FilesystemLocation,
  SettingsPanelActionAuthorization,
} from "@edenapp/types";
import { createContext, type JSX, useContext } from "solid-js";
import { localized } from "./components/generic-panel/utils";

const ActionsContext =
  createContext<() => readonly SettingsPanelActionAuthorization[]>();

/** Gives the panel's actions to the controls inside it. */
export function PanelActionsProvider(props: {
  actions: () => readonly SettingsPanelActionAuthorization[];
  children: JSX.Element;
}) {
  return (
    <ActionsContext.Provider value={props.actions}>
      {props.children}
    </ActionsContext.Provider>
  );
}

/** Asks the operator for the file of an action that declares one. */
export function useActionFile() {
  const actions = useContext(ActionsContext);
  const input = (actionId: string) =>
    actions?.().find(({ id }) => id === actionId);
  return {
    declares: (actionId: string) => !!input(actionId)?.file,
    /** Resolves to `null` when the operator cancels. */
    pick: (actionId: string): Promise<FilesystemLocation | null> => {
      const action = input(actionId);
      const extensions = action?.file?.extensions;
      return filePicker.openFile({
        title: localized(action?.label),
        filters: extensions && [
          {
            name: extensions.map((extension) => `.${extension}`).join(", "),
            extensions,
          },
        ],
      });
    },
  };
}
