import type {
  SettingsCategory,
  SettingsPanelActionInvocation,
  SettingsPanelCustomSnapshot,
  SettingsPanelDefinition,
  SettingsPanelProviderContext,
  SettingsPanelSummary,
  SettingsPanelValue,
  SettingsPanelView,
} from "@edenapp/types";
import type * as Effect from "effect/Effect";
import type { SettingsPanelActionFailure } from "../../../api/settings";

export type PanelRenderer = "generic" | SettingsPanelCustomSnapshot["renderer"];
export type PanelSource = SettingsPanelSummary["source"];

export type InternalPanelLoad =
  | SettingsPanelView
  | { data?: SettingsPanelValue };
export interface InternalSettingsPanelProvider {
  load(
    context: SettingsPanelProviderContext,
  ): Effect.Effect<InternalPanelLoad, Error>;
  actions?: Record<
    string,
    (
      invocation: SettingsPanelActionInvocation,
      context: SettingsPanelProviderContext,
    ) => Effect.Effect<void, SettingsPanelActionFailure | Error>
  >;
}

export interface SettingsPanelRecord {
  definition: SettingsPanelDefinition;
  provider: InternalSettingsPanelProvider;
  source: PanelSource;
  renderer: PanelRenderer;
  ownerAppId?: string;
  generatedSettings?: SettingsCategory[];
  token: symbol;
  visible: boolean;
}
