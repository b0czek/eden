import { filePicker } from "@edenapp/tablets";
import type {
  FilesystemLocation,
  SettingsPanelActionAuthorization,
} from "@edenapp/types";
import { localized } from "./components/generic-panel/utils";

/**
 * Asks the operator for the file of an action that declares one. Resolves to
 * `null` when they cancel.
 */
export function pickActionFile(
  action: SettingsPanelActionAuthorization & {
    file: NonNullable<SettingsPanelActionAuthorization["file"]>;
  },
): Promise<FilesystemLocation | null> {
  const extensions = action.file.extensions;
  return filePicker.openFile({
    title: localized(action.label),
    filters: extensions && [
      {
        name: extensions.map((extension) => `.${extension}`).join(", "),
        extensions,
      },
    ],
  });
}
