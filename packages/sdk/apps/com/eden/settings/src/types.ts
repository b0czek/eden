import type {
  SettingsPanelActionInvocation,
  SettingsPanelActionResponse,
  SettingsPanelSnapshot,
  SettingsPanelSummary,
} from "@edenapp/types";
import type { FailureDisplay } from "./actionFailure";

export type LoadedPanel = SettingsPanelSnapshot;
/**
 * Runs a panel action. `display` says which parts of a failure the calling
 * node shows itself; the panel shows the rest.
 */
export type PanelAction = (
  instancePath: string,
  actionId: string,
  invocation?: SettingsPanelActionInvocation,
  display?: FailureDisplay,
) => Promise<SettingsPanelActionResponse>;
export type PanelCatalog = SettingsPanelSummary[];
