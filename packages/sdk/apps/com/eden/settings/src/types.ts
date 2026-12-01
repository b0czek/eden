import type {
  SettingsPanelActionInvocation,
  SettingsPanelActionResponse,
  SettingsPanelSnapshot,
  SettingsPanelSummary,
} from "@edenapp/types";

export type LoadedPanel = SettingsPanelSnapshot;
/**
 * Runs a panel action. `fields` names the invocation members whose failure
 * text the calling node shows next to its fields.
 */
export type PanelAction = (
  instancePath: string,
  actionId: string,
  invocation?: SettingsPanelActionInvocation,
  fields?: readonly string[],
) => Promise<SettingsPanelActionResponse>;
export type PanelCatalog = SettingsPanelSummary[];
