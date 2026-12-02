import type {
  SettingsPanelActionInvocation,
  SettingsPanelActionResponse,
  SettingsPanelSnapshot,
  SettingsPanelSummary,
} from "@edenapp/types";

export type LoadedPanel = SettingsPanelSnapshot;
/**
 * `prepare` runs first, while the control is busy. It resolves to the
 * invocation to send, or to `null` to send nothing. If it throws, the control
 * shows the usual failure notice.
 */
export type PanelAction = (
  instancePath: string,
  actionId: string,
  invocation?: SettingsPanelActionInvocation,
  prepare?: () => Promise<SettingsPanelActionInvocation | null>,
) => Promise<SettingsPanelActionResponse>;
export type PanelCatalog = SettingsPanelSummary[];
