import * as Data from "effect/Data";
import type { ProcessLaunchError } from "../../applications/processes/errors";
import type { ViewMutationError } from "../views/errors";

/** The panel does not exist or the current session cannot open it. */
export class SettingsPanelUnavailable extends Data.TaggedError(
  "SettingsPanelUnavailable",
)<{
  panelId: string;
  message: string;
}> {}

/** No single installed app can display settings panels. */
export class SettingsDisplayUnavailable extends Data.TaggedError(
  "SettingsDisplayUnavailable",
)<{
  reason: "missing" | "ambiguous";
  appIds?: string[];
  message: string;
}> {}

export type SettingsPanelOpenError =
  | SettingsPanelUnavailable
  | SettingsDisplayUnavailable
  | ProcessLaunchError
  | ViewMutationError;
